/**
 * Protected Vercel Serverless Function: /api/virustotal
 *
 * Server-side VirusTotal v3 integration using process.env.VT_API_KEY (never exposed to browser).
 * Fast-path architecture:
 * - POST /api/virustotal:
 *   1. Validates public HTTP/HTTPS URL.
 *   2. Checks existing VirusTotal report (`GET /api/v3/urls/{urlId}`) first for <300ms single-hop results.
 *   3. If unseen (404) or `forceRescan: true`, submits `POST /api/v3/urls` and does one fast check
 *      before returning `analysisId` so clients only poll when strictly necessary.
 * - GET /api/virustotal?analysisId=...:
 *   Fetches analysis status and real engine counts from `/api/v3/analyses/{id}`.
 */

const VT_BASE_URL = 'https://www.virustotal.com/api/v3';
const VT_FETCH_TIMEOUT_MS = 5000;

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

export function validatePublicHttpUrl(input) {
  if (typeof input !== 'string') {
    return { valid: false, error: 'URL must be provided as a string.' };
  }

  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { valid: false, error: 'URL is empty or exceeds maximum supported length.' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: 'Only public http:// or https:// URLs are eligible for external VirusTotal lookup.',
    };
  }

  if (isPrivateOrLocalHostname(parsed.hostname)) {
    return {
      valid: false,
      error: 'Local or private network URLs are blocked from external submission for privacy.',
    };
  }

  return { valid: true, url: parsed.toString(), hostname: parsed.hostname };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = VT_FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function getRequestBody(req) {
  if (req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body);
  }
  if (typeof req.body === 'string') {
    try {
      return Promise.resolve(JSON.parse(req.body));
    } catch {
      return Promise.resolve(null);
    }
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 32768) {
        req.destroy();
        resolve(null);
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function formatCompletedAnalysis(statsObj, resultsObj, { analysisId = null, date = null, permalink = null }) {
  const stats = statsObj || {
    malicious: 0,
    suspicious: 0,
    harmless: 0,
    undetected: 0,
    timeout: 0,
  };
  const results = resultsObj || {};
  const vendors = Object.entries(results).map(([vendorName, detail]) => ({
    name: vendorName,
    category: detail?.category || 'undetected',
    result: detail?.result || (detail?.category === 'harmless' ? 'clean' : detail?.category || 'unrated'),
    engine: detail?.engine_name || vendorName,
  }));

  const maliciousCount = Number(stats.malicious || 0);
  const suspiciousCount = Number(stats.suspicious || 0);
  const harmlessCount = Number(stats.harmless || 0);
  const undetectedCount = Number(stats.undetected || 0);
  const timeoutCount = Number(stats.timeout || 0);
  const totalEngines =
    vendors.length ||
    maliciousCount + suspiciousCount + harmlessCount + undetectedCount + timeoutCount;

  return {
    success: true,
    completed: true,
    isRealApi: true,
    analysisId,
    status: 'completed',
    stats,
    maliciousCount,
    suspiciousCount,
    flaggedCount: maliciousCount + suspiciousCount,
    harmlessCount,
    undetectedCount,
    totalEngines,
    vendors,
    date,
    permalink,
  };
}

export default async function handler(req, res) {
  const apiKey = process.env.VT_API_KEY?.trim();

  if (!apiKey) {
    return sendJson(res, 503, {
      success: false,
      unavailable: true,
      error: 'VirusTotal verification is unavailable: VT_API_KEY is not configured on the server.',
    });
  }

  // POST /api/virustotal — Fast-path existing URL report lookup, then submit if unseen
  if (req.method === 'POST') {
    const body = await getRequestBody(req);
    if (!body) {
      return sendJson(res, 400, { success: false, error: 'Invalid JSON request body.' });
    }

    const validation = validatePublicHttpUrl(body.url);
    if (!validation.valid) {
      return sendJson(res, 400, { success: false, error: validation.error });
    }

    const urlId = Buffer.from(validation.url).toString('base64url');
    const permalink = `https://www.virustotal.com/gui/url/${urlId}`;

    try {
      // 1. Fast-path: check if VirusTotal already has a recent analysis report (~200-400ms)
      if (!body.forceRescan) {
        try {
          const existingRes = await fetchWithTimeout(`${VT_BASE_URL}/urls/${encodeURIComponent(urlId)}`, {
            method: 'GET',
            headers: { 'x-apikey': apiKey, Accept: 'application/json' },
          });

          if (existingRes.ok) {
            const existingData = await existingRes.json().catch(() => null);
            const attrs = existingData?.data?.attributes;
            const stats = attrs?.last_analysis_stats;
            const total = stats
              ? Number(stats.malicious || 0) +
                Number(stats.suspicious || 0) +
                Number(stats.harmless || 0) +
                Number(stats.undetected || 0)
              : 0;

            if (total > 0) {
              return sendJson(res, 200, {
                submittedUrl: validation.url,
                urlId,
                cachedReport: true,
                ...formatCompletedAnalysis(stats, attrs?.last_analysis_results, {
                  analysisId: existingData?.data?.id || urlId,
                  date: attrs?.last_analysis_date || null,
                  permalink,
                }),
              });
            }
          }
        } catch {
          // Proceed cleanly to fresh submission if URL report fast-path misses or aborts
        }
      }

      // 2. Submit URL to /api/v3/urls when not cached on VirusTotal yet
      const formBody = new URLSearchParams({ url: validation.url });
      const vtResponse = await fetchWithTimeout(`${VT_BASE_URL}/urls`, {
        method: 'POST',
        headers: {
          'x-apikey': apiKey,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: formBody.toString(),
      });

      const vtData = await vtResponse.json().catch(() => null);
      if (!vtResponse.ok) {
        return sendJson(res, vtResponse.status >= 400 && vtResponse.status < 500 ? vtResponse.status : 502, {
          success: false,
          unavailable: vtResponse.status === 401 || vtResponse.status === 403 || vtResponse.status >= 500,
          error: vtData?.error?.message || `VirusTotal submission failed (HTTP ${vtResponse.status}).`,
        });
      }

      const analysisId = vtData?.data?.id;
      if (!analysisId) {
        return sendJson(res, 502, {
          success: false,
          unavailable: true,
          error: 'VirusTotal did not return an analysis ID.',
        });
      }

      return sendJson(res, 200, {
        success: true,
        completed: false,
        submittedUrl: validation.url,
        analysisId,
        urlId,
        permalink,
      });
    } catch {
      return sendJson(res, 502, {
        success: false,
        unavailable: true,
        error: 'Unable to reach VirusTotal API from server.',
      });
    }
  }

  // GET /api/virustotal?analysisId=... — Retrieve queued analysis status and engine results
  if (req.method === 'GET') {
    const requestUrl = new URL(req.url || '/api/virustotal', 'http://localhost');
    const analysisId = (req.query?.analysisId || requestUrl.searchParams.get('analysisId') || '').trim();

    if (!analysisId || !/^[a-zA-Z0-9_-]{8,200}$/.test(analysisId)) {
      return sendJson(res, 400, {
        success: false,
        error: 'A valid VirusTotal analysisId query parameter is required.',
      });
    }

    try {
      const vtResponse = await fetchWithTimeout(`${VT_BASE_URL}/analyses/${encodeURIComponent(analysisId)}`, {
        method: 'GET',
        headers: {
          'x-apikey': apiKey,
          Accept: 'application/json',
        },
      });

      const vtData = await vtResponse.json().catch(() => null);
      if (!vtResponse.ok) {
        return sendJson(res, vtResponse.status >= 400 && vtResponse.status < 500 ? vtResponse.status : 502, {
          success: false,
          unavailable: vtResponse.status === 401 || vtResponse.status === 403 || vtResponse.status >= 500,
          error: vtData?.error?.message || `VirusTotal lookup failed (HTTP ${vtResponse.status}).`,
        });
      }

      const attributes = vtData?.data?.attributes || {};
      const status = attributes.status || 'queued';

      if (status !== 'completed') {
        return sendJson(res, 200, {
          success: true,
          completed: false,
          status,
          analysisId,
        });
      }

      const parts = analysisId.split('-');
      const urlHash = parts.length >= 2 && parts[0] === 'u' ? parts[1] : null;
      const permalink = urlHash ? `https://www.virustotal.com/gui/url/${urlHash}` : null;

      return sendJson(
        res,
        200,
        formatCompletedAnalysis(attributes.stats, attributes.results, {
          analysisId,
          date: attributes.date || null,
          permalink,
        })
      );
    } catch {
      return sendJson(res, 502, {
        success: false,
        unavailable: true,
        error: 'Unable to retrieve VirusTotal analysis from server.',
      });
    }
  }

  return sendJson(res, 405, {
    success: false,
    error: 'Method not allowed. Use POST to submit a URL or GET with analysisId to retrieve results.',
  });
}
