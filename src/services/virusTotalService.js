/**
 * Protected VirusTotal v3 Frontend Client Service
 *
 * Talks exclusively to the protected backend endpoint `/api/virustotal`.
 * - Contains NO API keys (VT_API_KEY lives strictly on the backend).
 * - Never submits private data (UPI, Wi-Fi, vCard, phone, SMS text, local IPs).
 * - Never fabricates engine counts or fallback vendor lists on failure.
 */

const vtCacheMap = new Map();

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

/**
 * Step 1: Submit a public HTTP/HTTPS URL to /api/virustotal.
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
    const response = await fetch('/api/virustotal', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ url: cleanUrl }),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      return {
        success: false,
        status: 'unavailable',
        isRealApi: false,
        error: data?.error || `External submission failed (HTTP ${response.status}).`,
      };
    }

    return {
      success: true,
      submittedUrl: data.submittedUrl || cleanUrl,
      analysisId: data.analysisId,
      urlId: data.urlId,
      permalink: data.permalink || null,
    };
  } catch {
    return {
      success: false,
      status: 'unavailable',
      isRealApi: false,
      error: 'Unable to reach /api/virustotal endpoint.',
    };
  }
}

/**
 * Step 2: Fetch analysis status/result by analysisId from /api/virustotal.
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
    const response = await fetch(`/api/virustotal?analysisId=${encodeURIComponent(analysisId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      return {
        success: false,
        completed: false,
        status: 'unavailable',
        error: data?.error || `Failed to retrieve VirusTotal analysis (HTTP ${response.status}).`,
      };
    }

    return data;
  } catch {
    return {
      success: false,
      completed: false,
      status: 'unavailable',
      error: 'Network error while checking VirusTotal analysis status.',
    };
  }
}

/**
 * Full consented external check:
 * Submits URL to /api/virustotal, then polls the returned analysisId for completion.
 * Never fabricates results if the backend or VirusTotal is unavailable.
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
  if (vtCacheMap.has(cacheKey)) {
    return vtCacheMap.get(cacheKey);
  }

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

  onProgress?.('polling');
  const maxAttempts = 6;
  const pollIntervalMs = 1500;
  let lastError = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }

    const analysis = await fetchVirusTotalAnalysis(submitRes.analysisId);
    if (!analysis.success) {
      lastError = analysis.error;
      break;
    }

    if (analysis.completed) {
      const flaggedCount = Number(analysis.maliciousCount || 0) + Number(analysis.suspiciousCount || 0);
      const report = {
        success: true,
        status: 'checked',
        isRealApi: true,
        payload: submitRes.submittedUrl,
        analysisId: analysis.analysisId,
        verdict: flaggedCount > 0 ? 'suspicious' : 'no_known_indicators',
        maliciousCount: Number(analysis.maliciousCount || 0),
        suspiciousCount: Number(analysis.suspiciousCount || 0),
        flaggedCount,
        harmlessCount: Number(analysis.harmlessCount || 0),
        undetectedCount: Number(analysis.undetectedCount || 0),
        totalEngines: Number(analysis.totalEngines || 0),
        stats: analysis.stats,
        vendors: Array.isArray(analysis.vendors) ? analysis.vendors : [],
        permalink: analysis.permalink || submitRes.permalink,
        checkedAt: new Date().toISOString(),
      };

      vtCacheMap.set(cacheKey, report);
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
    error: lastError || 'VirusTotal analysis did not finish in time; view permalink or retry later.',
  };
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
