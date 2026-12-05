/**
 * Protected VirusTotal v3 Frontend Client Service
 *
 * Talks exclusively to the protected backend endpoint `/api/virustotal`.
 * Speed & UX optimizations:
 * - In-memory + sessionStorage 15-min TTL cache (0ms repeat lookups)
 * - In-flight request deduplication
 * - Single-request fast-path when backend resolves cached VT URL report immediately
 * - Fast progressive backoff polling + AbortController timeout when a fresh scan is queued
 */

const vtCacheMap = new Map();
const inFlightRequests = new Map();
const SESSION_CACHE_PREFIX = 'satya_vt_cache_v1_';
const CACHE_TTL_MS = 15 * 60 * 1000;
const CLIENT_TIMEOUT_MS = 7000;
const FAST_POLL_DELAYS_MS = [350, 550, 850, 1200, 1500];

function isPrivateOrLocalHostname(hostname = '') {
  const host = hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

/**
 * Checks whether the payload is strictly a public http:// or https:// URL
 * safe for external reputation lookup (if the user explicitly consents).
 */
export function isSubmittableHttpUrl(input) {
  if (typeof input !== 'string') return false;
  const trimmed = input.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (isPrivateOrLocalHostname(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

function getCachedReport(cacheKey) {
  const memEntry = vtCacheMap.get(cacheKey);
  if (memEntry && Date.now() - memEntry.cachedAt < CACHE_TTL_MS) {
    return memEntry.report;
  }

  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(SESSION_CACHE_PREFIX + cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.cachedAt && Date.now() - parsed.cachedAt < CACHE_TTL_MS && parsed.report?.isRealApi) {
          vtCacheMap.set(cacheKey, parsed);
          return parsed.report;
        }
        sessionStorage.removeItem(SESSION_CACHE_PREFIX + cacheKey);
      }
    }
  } catch {
    // Ignore storage quota / privacy errors
  }

  return null;
}

function setCachedReport(cacheKey, report) {
  if (!report?.isRealApi || report.status !== 'checked') return;
  const entry = { cachedAt: Date.now(), report };
  vtCacheMap.set(cacheKey, entry);
  try {
    if (typeof sessionStorage !== 'undefined') {
      // Store compact report to keep sessionStorage fast & tiny
      const compact = {
        cachedAt: entry.cachedAt,
        report: {
          ...report,
          vendors: Array.isArray(report.vendors) ? report.vendors.slice(0, 60) : [],
        },
      };
      sessionStorage.setItem(SESSION_CACHE_PREFIX + cacheKey, JSON.stringify(compact));
    }
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = CLIENT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const data = await response.json().catch(() => null);
    return { response, data };
  } finally {
    clearTimeout(timer);
  }
}

function normalizeCompletedReport(data, fallbackUrl) {
  const maliciousCount = Number(data.maliciousCount || 0);
  const suspiciousCount = Number(data.suspiciousCount || 0);
  const flaggedCount = maliciousCount + suspiciousCount;

  return {
    success: true,
    status: 'checked',
    isRealApi: true,
    payload: data.submittedUrl || fallbackUrl,
    analysisId: data.analysisId,
    verdict: flaggedCount > 0 ? 'suspicious' : 'no_known_indicators',
    maliciousCount,
    suspiciousCount,
    flaggedCount,
    harmlessCount: Number(data.harmlessCount || 0),
    undetectedCount: Number(data.undetectedCount || 0),
    totalEngines: Number(data.totalEngines || 0),
    stats: data.stats,
    vendors: Array.isArray(data.vendors) ? data.vendors : [],
    permalink: data.permalink || null,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Step 1: Lookup existing VT report or submit a public HTTP/HTTPS URL to /api/virustotal.
 */
export async function submitUrlToVirusTotal(url) {
  const cleanUrl = typeof url === 'string' ? url.trim() : '';
  if (!isSubmittableHttpUrl(cleanUrl)) {
    return {
      success: false,
      status: 'unavailable',
      isRealApi: false,
      error: 'Only public http:// or https:// URLs can be submitted externally.',
    };
  }

  try {
    const { response, data } = await fetchJsonWithTimeout('/api/virustotal', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ url: cleanUrl }),
    });

    if (!response.ok || !data?.success) {
      return {
        success: false,
        status: 'unavailable',
        isRealApi: false,
        error: data?.error || `External submission failed (HTTP ${response.status}).`,
      };
    }

    // Fast-path: backend returned full completed analysis immediately!
    if (data.completed && data.isRealApi) {
      return {
        success: true,
        completed: true,
        submittedUrl: data.submittedUrl || cleanUrl,
        analysisId: data.analysisId,
        permalink: data.permalink || null,
        reportData: data,
      };
    }

    return {
      success: true,
      completed: false,
      submittedUrl: data.submittedUrl || cleanUrl,
      analysisId: data.analysisId,
      urlId: data.urlId,
      permalink: data.permalink || null,
    };
  } catch (err) {
    return {
      success: false,
      status: 'unavailable',
      isRealApi: false,
      error: err?.name === 'AbortError'
        ? 'VirusTotal request timed out; please retry.'
        : 'Unable to reach /api/virustotal endpoint.',
    };
  }
}

/**
 * Step 2: Fetch queued analysis status/result by analysisId from /api/virustotal.
 */
export async function fetchVirusTotalAnalysis(analysisId) {
  if (!analysisId) {
    return {
      success: false,
      completed: false,
      status: 'failed',
      error: 'Missing VirusTotal analysis ID.',
    };
  }

  try {
    const { response, data } = await fetchJsonWithTimeout(
      `/api/virustotal?analysisId=${encodeURIComponent(analysisId)}`,
      { method: 'GET', headers: { Accept: 'application/json' } }
    );

    if (!response.ok || !data?.success) {
      return {
        success: false,
        completed: false,
        status: 'unavailable',
        error: data?.error || `Failed to retrieve VirusTotal analysis (HTTP ${response.status}).`,
      };
    }

    return data;
  } catch (err) {
    return {
      success: false,
      completed: false,
      status: 'unavailable',
      error: err?.name === 'AbortError'
        ? 'VirusTotal status check timed out.'
        : 'Network error while checking VirusTotal analysis status.',
    };
  }
}

/**
 * Full consented external check with instant cache, fast-path, and deduplicated in-flight queries.
 */
export async function checkUrlWithVirusTotal(url, options = {}) {
  const { onProgress } = options;
  const cleanUrl = typeof url === 'string' ? url.trim() : '';

  if (!isSubmittableHttpUrl(cleanUrl)) {
    return {
      success: false,
      status: 'unavailable',
      isRealApi: false,
      payload: cleanUrl,
      verdict: 'unverified',
      error: 'Private payloads (UPI, Wi-Fi, contacts, text) and local addresses are never submitted externally.',
    };
  }

  const cacheKey = `url:${cleanUrl.toLowerCase()}`;
  const cached = getCachedReport(cacheKey);
  if (cached) {
    return cached;
  }

  if (inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey);
  }

  const runCheck = async () => {
    onProgress?.('submitting');
    const submitRes = await submitUrlToVirusTotal(cleanUrl);
    if (!submitRes.success) {
      return {
        success: false,
        status: 'unavailable',
        isRealApi: false,
        payload: cleanUrl,
        verdict: 'unverified',
        error: submitRes.error,
      };
    }

    // Immediate single-request completion from VT URL cache
    if (submitRes.completed && submitRes.reportData) {
      const report = normalizeCompletedReport(submitRes.reportData, cleanUrl);
      setCachedReport(cacheKey, report);
      return report;
    }

    // Fresh scan queued -> progressive backoff polling
    onProgress?.('polling');
    let lastError = null;

    for (let attempt = 0; attempt <= FAST_POLL_DELAYS_MS.length; attempt++) {
      if (attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, FAST_POLL_DELAYS_MS[attempt - 1]));
      }

      const analysis = await fetchVirusTotalAnalysis(submitRes.analysisId);
      if (!analysis.success) {
        lastError = analysis.error;
        break;
      }

      if (analysis.completed) {
        const report = normalizeCompletedReport(analysis, submitRes.submittedUrl);
        if (!report.permalink) report.permalink = submitRes.permalink;
        setCachedReport(cacheKey, report);
        return report;
      }
    }

    return {
      success: false,
      status: 'unavailable',
      isRealApi: false,
      payload: submitRes.submittedUrl,
      analysisId: submitRes.analysisId,
      permalink: submitRes.permalink,
      verdict: 'unverified',
      error: lastError || 'VirusTotal queued the scan; view the permalink or retry in a few seconds.',
    };
  };

  const promise = runCheck().finally(() => {
    inFlightRequests.delete(cacheKey);
  });
  inFlightRequests.set(cacheKey, promise);
  return promise;
}

/**
 * Compatibility export — strictly requires explicit `externalConsent: true` AND
 * a public HTTP/HTTPS URL before contacting `/api/virustotal`.
 */
export async function analyzeScamGlobally(payload, source = 'link', options = {}) {
  const cleanPayload = payload ? String(payload).trim() : '';
  if (!options?.externalConsent) {
    return {
      success: false,
      status: 'not_checked',
      isRealApi: false,
      payload: cleanPayload,
      source,
      verdict: 'unverified',
    };
  }

  return checkUrlWithVirusTotal(cleanPayload, options);
}

export const analyzeWithVirusTotal = analyzeScamGlobally;
