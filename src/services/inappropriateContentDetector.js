/**
 * Local Content & Payload Security Analyzer
 * SATYA-GPT — Honest Local Heuristic & Parsed Payload Analysis
 *
 * Strictly separates local heuristic pattern matching from verified external lookups:
 * - Three explicit verdicts:
 *   1. 'suspicious'          -> Suspicious (Known threat indicators found)
 *   2. 'no_known_indicators' -> No known indicators (Initial checks passed; does not guarantee safety)
 *   3. 'unverified'          -> Unverified (External verification failed, unavailable, or not performed)
 * - Never fabricates server IPs, server locations, ASNs, SSL ciphers, domain ages,
 *   registrars, redirect chains, confidence percentages, or national incident statistics.
 * - Uses 'Not checked' whenever external/infrastructure lookup was not executed.
 */

import { HIGH_RISK_TLDS, detectWebsiteClone, analyzeCloneAndAdThreat } from './cloneAndAdDetector.js';
import { scanPayloadOffline } from './offlineAiEngine.js';
import { detectFakeNews } from './fakeNewsDetector.js';

// ── 1. LOCAL HEURISTIC KEYWORD & PATTERN REGISTRIES ─────────────────────────

// A) 18+ Adult, Explicit & NSFW Keywords / TLDs
const ADULT_EXPLICIT_PATTERNS = [
  /\b18\+\b/i,
  /\bxxx\b/i,
  /\bporn(o|ography)?\b/i,
  /\bnude(s)?\b/i,
  /\bsex(ual|y|chat)?\b/i,
  /\berotic\b/i,
  /\bescort(s|service)?\b/i,
  /\bstripper(s)?\b/i,
  /\bcam(girl|model|show|site)s?\b/i,
  /\bnsfw\b/i,
  /\bhentai\b/i,
  /\bonlyfans\b/i,
  /\bwebcam-?live\b/i,
  /\bcall-?girl(s)?\b/i,
  /\bsensual-?(video|chat|call)\b/i,
  /\bdating-?hookup\b/i,
  /\bcasual-?hookup\b/i,
  /\bprivate-?cam\b/i,
  /\bdesi-?girls?-?(mms|leak|video)\b/i,
  /\blive-?sex\b/i,
  /\badult-?(content|site|portal|video|chat)\b/i,
  /\bmature-?dating\b/i,
  /\bincest|milf|bdsm\b/i,
];

const ADULT_TLDS = ['.xxx', '.adult', '.porn', '.sex'];

// B) Unregulated Betting, Gambling & Casino Patterns
const BETTING_GAMBLING_PATTERNS = [
  /\bmahadev(-|\s)?(online)?(-|\s)?book\b/i,
  /\blotus365\b/i,
  /\b1xbet\b/i,
  /\bbet365\b/i,
  /\bparimatch\b/i,
  /\bdafabet\b/i,
  /\bstake\.com\b/i,
  /\bfairplay\b/i,
  /\bsatta(-|\s)?matka\b/i,
  /\bkalyan(-|\s)?matka\b/i,
  /\bgali(-|\s)?disawar\b/i,
  /\bcolor(-|\s)?prediction\b/i,
  /\bdamon(-|\s)?games\b/i,
  /\btc(-|\s)?lottery\b/i,
  /\bbdg(-|\s)?win\b/i,
  /\baviator(-|\s)?game\b/i,
  /\bteen(-|\s)?patti(-|\s)?(cash|real)\b/i,
  /\breal(-|\s)?cash(-|\s)?rummy\b/i,
  /\bwin(-|\s)?real(-|\s)?money\b/i,
  /\bbet(-|\s)?on(-|\s)?cricket\b/i,
  /\bcasino(-|\s)?online\b/i,
  /\broulette(-|\s)?cash\b/i,
  /\bslot(-|\s)?machine(-|\s)?jackpot\b/i,
  /\binstant(-|\s)?withdrawal(-|\s)?game\b/i,
  /\bdeposit-?₹?\d+-?get-?₹?\d+\b/i,
];

// C) Predatory Minor / Game Currency Lure Patterns
const PREDATORY_CHILD_PATTERNS = [
  /free(-|\s)?robux/i,
  /robux(-|\s)?generator/i,
  /free(-|\s)?fire(-|\s)?(diamonds|coins)/i,
  /free(-|\s)?bgmi(-|\s)?uc/i,
  /free(-|\s)?vbucks/i,
  /brawl(-|\s)?stars(-|\s)?gems/i,
  /subway(-|\s)?surfers(-|\s)?unlimited/i,
  /kids(-|\s)?earn(-|\s)?money(-|\s)?online/i,
  /claim(-|\s)?gift(-|\s)?card(-|\s)?generator/i,
  /mod(-|\s)?apk(-|\s)?unlimited(-|\s)?money/i,
];

// D) Direct Executable / Package Download Links
const MALICIOUS_APK_PATTERNS = [
  /\.apk(\?|$)/i,
  /\.exe(\?|$)/i,
  /\.bat(\?|$)/i,
  /\.scr(\?|$)/i,
  /\.vbs(\?|$)/i,
  /e-?challan(-|\s)?(pay|traffic)?\.apk/i,
  /pm-?kisan(-|\s)?(yojana)?\.apk/i,
  /whatsapp-?pink\.apk/i,
  /bank-?update(-|\s)?kyc\.apk/i,
  /device-?admin-?request/i,
];

// E) Deceptive Financial & UPI Lures (Promising credit/refund in a debit request)
const DECEPTIVE_FINANCIAL_LURES = [
  /cashback(-|\s)?(claim|reward|received|bonus)/i,
  /lottery(-|\s)?(prize|winner|claim|won)/i,
  /electricity(-|\s)?bill(-|\s)?refund/i,
  /kyc(-|\s)?verification(-|\s)?refund/i,
  /scan(-|\s)?to(-|\s)?receive/i,
  /receive(-|\s)?₹?\d+/i,
  /income(-|\s)?tax(-|\s)?refund(-|\s)?claim/i,
  /kavach(-|\s)?cash(-|\s)?bonus/i,
  /free(-|\s)?recharge/i,
];

// ── 2. THREE-STATE STATUS METADATA ──────────────────────────────────────────

export const SECURITY_STATES = {
  suspicious: {
    status: 'suspicious',
    label: 'Suspicious',
    subtitle: 'Known threat indicators found',
    explanation: 'A local rule or verified external threat source has identified suspicious indicators.',
  },
  no_known_indicators: {
    status: 'no_known_indicators',
    label: 'No known indicators',
    subtitle: 'Initial checks passed',
    explanation: 'No known indicators were found. This does not guarantee safety.',
  },
  unverified: {
    status: 'unverified',
    label: 'Unverified',
    subtitle: 'Insufficient information',
    explanation: 'External verification failed, is unavailable, or has not been performed.',
  },
};

// ── 3. PRIVATE IP & SUBMITTABLE URL VALIDATION ──────────────────────────────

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

// ── 4. QR & PAYLOAD PARSER ──────────────────────────────────────────────────

/**
 * Parses raw scanned string into structured fields strictly extracted from the input.
 */
export function parseQrPayload(rawText = '') {
  const text = String(rawText || '').trim();
  if (!text) {
    return { type: 'empty', raw: '', isPrivatePayload: true, canSubmitExternally: false, details: {} };
  }

  // 1. UPI Payment URI (Private payment data — never submit externally)
  if (/^upi:\/\//i.test(text)) {
    try {
      const normalized = new URL(text.replace(/^upi:\/\//i, 'https://upi/'));
      const pa = normalized.searchParams.get('pa') || '';
      const pn = normalized.searchParams.get('pn') || '';
      const am = normalized.searchParams.get('am') || '';
      const cu = normalized.searchParams.get('cu') || 'INR';
      const tn = normalized.searchParams.get('tn') || '';
      const mc = normalized.searchParams.get('mc') || '';

      return {
        type: 'upi',
        raw: text,
        isPrivatePayload: true,
        canSubmitExternally: false,
        details: {
          payeeAddress: pa,
          payeeName: pn ? decodeURIComponent(pn) : '',
          amount: am,
          currency: cu,
          transactionNote: tn ? decodeURIComponent(tn) : '',
          merchantCode: mc,
        },
      };
    } catch {
      const matchPa = text.match(/pa=([^&]+)/i);
      const matchPn = text.match(/pn=([^&]+)/i);
      const matchAm = text.match(/am=([^&]+)/i);
      const matchTn = text.match(/tn=([^&]+)/i);

      return {
        type: 'upi',
        raw: text,
        isPrivatePayload: true,
        canSubmitExternally: false,
        details: {
          payeeAddress: matchPa ? decodeURIComponent(matchPa[1]) : '',
          payeeName: matchPn ? decodeURIComponent(matchPn[1]) : '',
          amount: matchAm ? matchAm[1] : '',
          currency: 'INR',
          transactionNote: matchTn ? decodeURIComponent(matchTn[1]) : '',
          merchantCode: '',
        },
      };
    }
  }

  // 2. Wi-Fi Configuration (Private credentials — never submit externally)
  if (/^WIFI:/i.test(text)) {
    const ssidMatch = text.match(/S:([^;]*);/i);
    const typeMatch = text.match(/T:([^;]*);/i);
    const hiddenMatch = text.match(/H:([^;]*);/i);

    return {
      type: 'wifi',
      raw: text,
      isPrivatePayload: true,
      canSubmitExternally: false,
      details: {
        ssid: ssidMatch ? ssidMatch[1] : 'Not specified',
        encryption: typeMatch ? typeMatch[1] || 'None' : 'Not specified',
        isHidden: hiddenMatch ? hiddenMatch[1].toLowerCase() === 'true' : false,
      },
    };
  }

  // 3. vCard Contact (Personal PII — never submit externally)
  if (/^BEGIN:VCARD/i.test(text)) {
    const fnMatch = text.match(/FN:([^\r\n]+)/i);
    const telMatch = text.match(/TEL[^:]*:([^\r\n]+)/i);
    const emailMatch = text.match(/EMAIL[^:]*:([^\r\n]+)/i);

    return {
      type: 'vcard',
      raw: text,
      isPrivatePayload: true,
      canSubmitExternally: false,
      details: {
        fullName: fnMatch ? fnMatch[1].trim() : 'Not specified',
        phone: telMatch ? telMatch[1].trim() : '',
        email: emailMatch ? emailMatch[1].trim() : '',
      },
    };
  }

  // 4. Telephone / SMS / Bitcoin URIs (Private or non-HTTP schemes)
  if (/^(tel|sms|smsto|mailto|bitcoin):/i.test(text)) {
    const scheme = text.split(':')[0].toLowerCase();
    return {
      type: scheme,
      raw: text,
      isPrivatePayload: true,
      canSubmitExternally: false,
      details: {
        scheme,
        value: text.slice(scheme.length + 1),
      },
    };
  }

  // 5. Public HTTP / HTTPS Web URL (or domain-like string without whitespace)
  const hasExplicitHttpScheme = /^https?:\/\//i.test(text);
  const looksLikeBareUrl = !/\s/.test(text) && (/^www\./i.test(text) || /^[a-z0-9.-]+\.[a-z]{2,}(\/|$|\?)/i.test(text));

  if (hasExplicitHttpScheme || looksLikeBareUrl) {
    try {
      const candidateUrl = hasExplicitHttpScheme ? text : `https://${text}`;
      const urlObj = new URL(candidateUrl);
      const isPrivateHost = isPrivateOrLocalHostname(urlObj.hostname);
      const isHttpProtocol = urlObj.protocol === 'http:' || urlObj.protocol === 'https:';

      return {
        type: 'url',
        raw: text,
        isPrivatePayload: isPrivateHost,
        canSubmitExternally: hasExplicitHttpScheme && isHttpProtocol && !isPrivateHost,
        details: {
          scheme: hasExplicitHttpScheme ? urlObj.protocol.replace(':', '') : 'Not specified',
          protocol: urlObj.protocol.replace(':', ''),
          hostname: urlObj.hostname,
          pathname: urlObj.pathname,
          search: urlObj.search,
          isHttps: hasExplicitHttpScheme ? urlObj.protocol === 'https:' : false,
          hasExplicitScheme: hasExplicitHttpScheme,
          isPrivateHost,
        },
      };
    } catch {
      return {
        type: 'text',
        raw: text,
        isPrivatePayload: true,
        canSubmitExternally: false,
        details: {
          length: text.length,
          lines: text.split('\n').length,
        },
      };
    }
  }

  // 6. Default Plain Text
  return {
    type: 'text',
    raw: text,
    isPrivatePayload: true,
    canSubmitExternally: false,
    details: {
      length: text.length,
      lines: text.split('\n').length,
    },
  };
}

// ── 5. HONEST TECHNICAL DETAILS BUILDER (NO FABRICATED VALUES) ──────────────

function buildHonestTechnicalDetails(parsed, vtReport) {
  const isUrl = parsed.type === 'url';
  const isUpi = parsed.type === 'upi';
  const hasRealVt = Boolean(vtReport?.isRealApi && vtReport?.status === 'checked');
  const vtUnavailable = Boolean(
    vtReport && (vtReport.status === 'unavailable' || vtReport.status === 'failed' || vtReport.status === 'error')
  );

  let sslCertificate = 'Not applicable';
  if (isUrl) {
    if (!parsed.details.hasExplicitScheme) {
      sslCertificate = 'Not checked (no URL scheme specified)';
    } else if (parsed.details.isHttps) {
      sslCertificate = 'Not checked (HTTPS scheme in URL — certificate chain not verified by browser)';
    } else {
      sslCertificate = 'Unencrypted http:// scheme (not verified)';
    }
  }

  let externalReputation = 'Not checked';
  if (hasRealVt) {
    externalReputation = `Checked via VirusTotal v3 (${vtReport.maliciousCount} malicious, ${vtReport.suspiciousCount} suspicious, ${vtReport.harmlessCount} harmless, ${vtReport.undetectedCount} undetected across ${vtReport.totalEngines} engines)`;
  } else if (vtUnavailable) {
    externalReputation = `Unavailable (${vtReport.error || 'External verification failed'})`;
  } else if (parsed.isPrivatePayload) {
    externalReputation = 'Not checked (private payload type is kept local for privacy)';
  }

  const externalChecks = {
    serverIp: 'Not checked',
    serverLocation: 'Not checked',
    hostingProvider: 'Not checked',
    sslCertificate,
    domainAge: 'Not checked',
    registrar: 'Not checked',
    redirectChain: 'Not checked',
    externalReputation,
  };

  let upiFields = null;
  if (isUpi) {
    const { payeeAddress = '', payeeName = '', amount = '', currency = 'INR', transactionNote = '', merchantCode = '' } = parsed.details;
    upiFields = {
      payeeVpa: payeeAddress || 'Not present',
      payeeName: payeeName || 'Not present',
      requestedAmount: amount ? `${amount} ${currency}` : 'Not specified',
      transactionNote: transactionNote || 'Not present',
      merchantCode: merchantCode || 'Not present',
    };
  }

  return {
    payloadType: parsed.type,
    isPrivatePayload: parsed.isPrivatePayload,
    canSubmitExternally: parsed.canSubmitExternally,
    parsedUrl: isUrl ? parsed.details : null,
    upiFields,
    wifiFields: parsed.type === 'wifi' ? parsed.details : null,
    vcardFields: parsed.type === 'vcard' ? parsed.details : null,
    externalChecks,
  };
}

// ── 6. EDUCATIONAL CONTEXT & REFERENCE COMPARISON (ZERO FAKE STATS) ─────────

function buildRelatedContext(raw, parsed, categoryKey, status, vtReport) {
  let comparison = null;
  if (categoryKey === 'phishing') {
    const clone = detectWebsiteClone(raw);
    if (clone?.isClone) {
      comparison = {
        isSpoofed: true,
        impersonatedBrand: clone.brand,
        scannedTarget: clone.spoofedDomain || raw,
        officialReference: clone.officialDomain && clone.officialDomain !== 'Unknown / Unverified'
          ? `https://${clone.officialDomain}`
          : null,
        note: `Local brand keyword rule matched keywords for ${clone.brand}, while the host does not match official domains in the local reference list.`,
      };
    }
  }

  const ruleDescriptions = {
    adult: {
      summary: 'Contains explicit 18+ keywords or an adult TLD flagged by local content filters.',
      impact: 'May lead to adult websites, unverified billing prompts, or inappropriate exposure for minors.',
    },
    gambling: {
      summary: 'Matches local keyword patterns associated with gambling, betting, or lottery lures.',
      impact: 'May expose users to unregulated betting portals or financial loss.',
    },
    upi_scam: {
      summary: 'UPI URI requests an outbound payment while using refund, cashback, prize, or support language.',
      impact: 'Scanning a UPI pay URI initiates a money transfer OUT of your account when you authorize with a UPI PIN.',
    },
    predatory_minor: {
      summary: 'Matches gaming currency giveaway patterns ("Free Robux / Diamonds / UC") that commonly harvest credentials.',
      impact: 'May trick minors into sharing family account credentials or installing unwanted software.',
    },
    malware: {
      summary: 'Links directly to an executable or Android package (.apk, .exe, .bat, .scr, .vbs).',
      impact: 'Sideloading unverified executables outside official app stores poses high malware and OTP interception risk.',
    },
    phishing: {
      summary: 'URL or host matches suspicious patterns (impersonation keywords, disposable TLD, private IP, or unencrypted banking keywords).',
      impact: 'Deceptive domains may harvest login credentials, card numbers, or OTP codes.',
    },
    sms_scam: {
      summary: 'Message contains high-risk urgency or financial fraud keywords matched by local rules.',
      impact: 'Common social-engineering pressure tactics used to solicit unauthorized payments or OTPs.',
    },
    external_flagged: {
      summary: 'One or more external VirusTotal engines flagged this URL as malicious or suspicious.',
      impact: 'External threat intelligence has reported risk for this URL.',
    },
  };

  let patternSummary;
  if (status === 'suspicious') {
    patternSummary = ruleDescriptions[categoryKey] || {
      summary: 'Local heuristics or checked VirusTotal engines detected suspicious indicators.',
      impact: 'Avoid interacting with the destination unless independently verified.',
    };
  } else if (status === 'no_known_indicators') {
    patternSummary = {
      summary: 'No local threat rules matched, and the checked VirusTotal engines reported zero malicious or suspicious detections.',
      impact: 'Passing initial checks reduces known risk signals, but never guarantees a site or file is completely safe.',
    };
  } else {
    patternSummary = {
      summary: vtReport?.error
        ? `External verification could not be completed (${vtReport.error}). Local rules found no known indicators.`
        : parsed.isPrivatePayload
        ? 'Local format checks found no suspicious indicators. External lookup was not performed because private payloads are kept local.'
        : 'Local checks found no known indicators, but external verification has not been performed yet.',
      impact: 'Proceed with caution when interacting with unverified links or QR codes.',
    };
  }

  return {
    comparison,
    patternSummary,
  };
}

// ── 7. UNIFIED EVALUATOR & CLASSIFIER ───────────────────────────────────────

/**
 * Evaluates a scanned QR payload, URL, or SMS text with strict honesty.
 *
 * @param {string} payload - Raw string
 * @param {object} options - { isChildMode?: boolean, vtReport?: object | null, source?: string }
 */
export function detectInappropriateContent(payload = '', options = {}) {
  const { isChildMode = false, vtReport = null } = options;
  const raw = String(payload || '').trim();
  const lower = raw.toLowerCase();
  const parsed = parseQrPayload(raw);

  const indicators = [];
  const safetyAdvice = [];
  let isInappropriate = false;
  let hasLocalThreat = false;
  let hasExternalThreat = false;
  let categoryKey = 'unverified';
  let category = 'Unverified Content';
  let isChildSafetyViolation = false;

  // Empty check
  if (!raw) {
    const emptyMeta = SECURITY_STATES.unverified;
    return {
      rawPayload: '',
      parsedType: 'empty',
      parsedDetails: {},
      status: emptyMeta.status,
      statusLabel: emptyMeta.label,
      statusSubtitle: emptyMeta.subtitle,
      statusExplanation: emptyMeta.explanation,
      verdict: 'UNVERIFIED',
      title: 'Empty Input',
      reason: emptyMeta.explanation,
      isSuspicious: false,
      isInappropriate: false,
      isChildSafetyViolation: false,
      isPrivatePayload: true,
      canSubmitExternally: false,
      localRulesMatched: [],
      indicators: [],
      safetyAdvice: ['Provide a QR code, URL, or message to inspect.'],
      technicalDetails: buildHonestTechnicalDetails(parsed, null),
      relatedContent: buildRelatedContext('', parsed, 'unverified', 'unverified', null),
      vtReport: null,
      timestamp: new Date().toISOString(),
    };
  }

  // ── LOCAL HEURISTIC CHECKS ────────────────────────────────────────────────

  // Rule 1: 18+ Adult / Explicit Content
  const isAdultMatch = ADULT_EXPLICIT_PATTERNS.some((pat) => pat.test(lower));
  const hasAdultTld = ADULT_TLDS.some((tld) => lower.includes(tld));
  if (isAdultMatch || hasAdultTld) {
    isInappropriate = true;
    hasLocalThreat = true;
    isChildSafetyViolation = true;
    categoryKey = 'adult';
    category = '18+ Adult / Explicit Content';
    indicators.push('Local keyword/TLD rule matched 18+ or sexually explicit terminology');
    safetyAdvice.push('Avoid opening age-restricted links, especially if minors may be nearby.');
    safetyAdvice.push('Do not submit phone numbers, OTPs, or payment details on unknown portals.');
  }

  // Rule 2: Betting & Gambling Patterns
  const isBettingMatch = BETTING_GAMBLING_PATTERNS.some((pat) => pat.test(lower));
  if (isBettingMatch) {
    isInappropriate = true;
    hasLocalThreat = true;
    isChildSafetyViolation = true;
    if (categoryKey === 'unverified') {
      categoryKey = 'gambling';
      category = 'Betting & Gambling Pattern';
    }
    indicators.push('Local keyword rule matched online betting, casino, or gambling terminology');
    safetyAdvice.push('Verify legal authorization before transacting with any gaming or betting service.');
  }

  // Rule 3: Deceptive UPI Payment Request
  if (parsed.type === 'upi') {
    const { payeeAddress = '', payeeName = '', amount = '', transactionNote = '' } = parsed.details;
    const upiCombined = `${payeeAddress} ${payeeName} ${transactionNote}`.toLowerCase();

    const hasDeceptiveLure = DECEPTIVE_FINANCIAL_LURES.some((pat) => pat.test(upiCombined));
    const hasSuspiciousVpa = /refund|bonus|cashback|lottery|reward|customer-care|helpdesk/i.test(payeeAddress);
    const hasSpecifiedAmount = Number.parseFloat(amount) > 0;

    if (hasDeceptiveLure || hasSuspiciousVpa || (hasSpecifiedAmount && /receive|refund|prize|bonus/i.test(transactionNote))) {
      hasLocalThreat = true;
      if (categoryKey === 'unverified') {
        categoryKey = 'upi_scam';
        category = 'Suspicious UPI Payment Request';
      }
      indicators.push(
        `UPI payment URI (${payeeAddress || 'unknown VPA'}) uses refund/cashback/reward language while initiating a payment request`
      );
      if (hasSpecifiedAmount) {
        indicators.push(`URI pre-fills payment amount: ${amount} ${parsed.details.currency || 'INR'}`);
      }
      safetyAdvice.push('UPI PIN is only required to SEND money — never enter your PIN expecting to receive a refund or prize.');
    }
  }

  // Rule 4: Predatory Minor Gaming Currency Traps
  const isChildTrap = PREDATORY_CHILD_PATTERNS.some((pat) => pat.test(lower));
  if (isChildTrap) {
    isInappropriate = true;
    hasLocalThreat = true;
    isChildSafetyViolation = true;
    if (categoryKey === 'unverified') {
      categoryKey = 'predatory_minor';
      category = 'Predatory Gaming Currency Lure';
    }
    indicators.push('Local rule matched free in-game currency giveaway bait (e.g. Robux/Diamonds/UC)');
    safetyAdvice.push('In-game currencies should only be purchased inside official verified app stores.');
  }

  // Rule 5: Direct Executable / APK Links
  const isMaliciousApk = MALICIOUS_APK_PATTERNS.some((pat) => pat.test(lower));
  if (isMaliciousApk) {
    hasLocalThreat = true;
    if (categoryKey === 'unverified') {
      categoryKey = 'malware';
      category = 'Direct Executable / APK Link';
    }
    indicators.push('Payload links directly to a downloadable executable/package (.apk, .exe, .bat, .scr, .vbs)');
    safetyAdvice.push('Avoid installing .apk or executable files from unverified QR codes or links.');
  }

  // Rule 6: Brand Impersonation / Copycat Clone & Ad Heuristic Checks
  const cloneAndAd = analyzeCloneAndAdThreat(raw, isChildMode);
  if (cloneAndAd.hasThreat) {
    hasLocalThreat = true;
    if (cloneAndAd.ageAnalysis?.isAgeRestricted) {
      isInappropriate = true;
      isChildSafetyViolation = true;
    }
    if (categoryKey === 'unverified') {
      categoryKey = cloneAndAd.cloneAnalysis?.isClone ? 'phishing' : 'phishing';
      category = cloneAndAd.cloneAnalysis?.isClone
        ? 'Potential Brand Impersonation / Clone'
        : cloneAndAd.ageAnalysis?.category || 'Suspicious Pattern';
    }
    for (const ind of cloneAndAd.indicators || []) {
      if (!indicators.includes(ind)) indicators.push(ind);
    }
    if (cloneAndAd.cloneAnalysis?.officialDomain && cloneAndAd.cloneAnalysis.officialDomain !== 'Unknown / Unverified') {
      safetyAdvice.push(`Official brand domain in local reference list: https://${cloneAndAd.cloneAnalysis.officialDomain}`);
    }
  }

  // Rule 7: Unencrypted http:// with sensitive words, high-risk TLD phishing, or private IP redirect
  if (parsed.type === 'url') {
    const host = parsed.details?.hostname || '';
    const hasBadTld = HIGH_RISK_TLDS.some((tld) => host.endsWith(tld));
    const hasSensitiveTerms = /kyc|pan|verify|claim|lottery|free|bonus|gift|bank-login|netbanking|otp|password/i.test(raw);

    if (parsed.details?.isPrivateHost && parsed.details?.hasExplicitScheme) {
      hasLocalThreat = true;
      if (categoryKey === 'unverified') {
        categoryKey = 'phishing';
        category = 'Local / Private Network Redirect';
      }
      indicators.push(`URL points to a local or private network address (${host})`);
    } else if (hasBadTld && hasSensitiveTerms) {
      hasLocalThreat = true;
      if (categoryKey === 'unverified') {
        categoryKey = 'phishing';
        category = 'Suspicious High-Risk TLD Pattern';
      }
      indicators.push(`Domain (${host}) uses a frequently abused TLD combined with sensitive account/reward terms`);
    } else if (parsed.details?.hasExplicitScheme && !parsed.details?.isHttps && hasSensitiveTerms) {
      hasLocalThreat = true;
      if (categoryKey === 'unverified') {
        categoryKey = 'phishing';
        category = 'Unencrypted HTTP with Sensitive Keywords';
      }
      indicators.push('URL uses unencrypted http:// alongside banking, KYC, or credential keywords');
    }
  }

  // Rule 8: Offline SMS / Fake News Heuristics (when analyzing messages/text)
  const offlineCheck = scanPayloadOffline(raw, isChildMode);
  if (offlineCheck.status === 'suspicious') {
    hasLocalThreat = true;
    if (categoryKey === 'unverified') {
      categoryKey = 'sms_scam';
      category = offlineCheck.category || 'Suspicious Pattern';
    }
    if (offlineCheck.reason && !indicators.includes(offlineCheck.reason)) {
      indicators.push(offlineCheck.reason);
    }
  }

  const fakeNewsCheck = detectFakeNews(raw);
  if (fakeNewsCheck.isFakeNews) {
    hasLocalThreat = true;
    if (categoryKey === 'unverified') {
      categoryKey = 'sms_scam';
      category = fakeNewsCheck.category || 'Misinformation Pattern';
    }
    for (const ind of fakeNewsCheck.indicators || []) {
      if (!indicators.includes(ind)) indicators.push(ind);
    }
  }

  // ── EXTERNAL VERIFIED INTELLIGENCE (VIRUSTOTAL API ONLY) ──────────────────

  const hasRealVtChecked = Boolean(vtReport && vtReport.isRealApi === true && vtReport.status === 'checked');
  const vtFailedOrUnavailable = Boolean(
    vtReport && (vtReport.status === 'unavailable' || vtReport.status === 'failed' || vtReport.status === 'error')
  );

  if (hasRealVtChecked && (vtReport.maliciousCount > 0 || vtReport.suspiciousCount > 0)) {
    hasExternalThreat = true;
    if (categoryKey === 'unverified') {
      categoryKey = 'external_flagged';
      category = 'External Threat Feed Detection';
    }
    indicators.push(
      `VirusTotal v3 reported ${vtReport.maliciousCount} malicious and ${vtReport.suspiciousCount} suspicious detections across ${vtReport.totalEngines} engines`
    );
  }

  // ── FINAL THREE-STATE RESOLUTION ──────────────────────────────────────────

  let stateMeta;
  let title;
  let reason;

  if (hasLocalThreat || hasExternalThreat) {
    stateMeta = SECURITY_STATES.suspicious;
    title = category !== 'Unverified Content' ? `Suspicious: ${category}` : 'Suspicious Content Detected';
    reason = hasExternalThreat && hasLocalThreat
      ? 'Both local heuristic rules and external VirusTotal checks found suspicious indicators.'
      : hasExternalThreat
      ? `VirusTotal v3 identified suspicious indicators (${vtReport.maliciousCount} malicious, ${vtReport.suspiciousCount} suspicious).`
      : 'Local heuristic rules identified suspicious indicators.';

    if (safetyAdvice.length === 0) {
      safetyAdvice.push('Do not enter passwords, OTPs, PINs, or payment details on unverified destinations.');
      safetyAdvice.push('Independently verify using an official bookmarked website or helpline.');
    }
  } else if (hasRealVtChecked) {
    stateMeta = SECURITY_STATES.no_known_indicators;
    categoryKey = 'clean_initial';
    category = 'No Known Indicators';
    title = 'No known indicators';
    reason = `Local heuristics and ${vtReport.totalEngines} VirusTotal v3 engines found no known threat indicators. This does not guarantee safety.`;
    indicators.push(`Local heuristic rules found 0 matching threat patterns`);
    indicators.push(
      `VirusTotal v3 checked ${vtReport.totalEngines} engines: 0 malicious, 0 suspicious (${vtReport.harmlessCount} harmless, ${vtReport.undetectedCount} undetected)`
    );
    safetyAdvice.push('Even when initial checks pass, verify the domain spelling and use HTTPS before entering sensitive details.');
  } else {
    stateMeta = SECURITY_STATES.unverified;
    categoryKey = 'unverified';
    category = 'Unverified';
    title = 'Unverified';
    if (vtFailedOrUnavailable) {
      reason = `Local pattern rules found no known indicators, but external verification failed or is unavailable${vtReport?.error ? ` (${vtReport.error})` : ''}.`;
    } else if (parsed.isPrivatePayload) {
      reason = 'Local checks found no known indicators. External verification has not been performed because private payment, contact, Wi-Fi, or text payloads are kept local.';
    } else {
      reason = 'Local checks found no known indicators, but external verification has not been performed yet.';
    }
    safetyAdvice.push('Do not trust unknown links or payment requests automatically. Verify the source before proceeding.');
  }

  // Helpful note if hostname matches an official brand string (without claiming certificate verification)
  if (cloneAndAd.cloneAnalysis?.isVerifiedOfficial) {
    indicators.push(
      `Hostname string matches ${cloneAndAd.cloneAnalysis.brand} in local reference list (SSL/TLS certificate not verified by browser)`
    );
  }

  const technicalDetails = buildHonestTechnicalDetails(parsed, vtReport);
  const relatedContent = buildRelatedContext(raw, parsed, categoryKey, stateMeta.status, vtReport);

  return {
    rawPayload: raw,
    parsedType: parsed.type,
    parsedDetails: parsed.details,
    isPrivatePayload: parsed.isPrivatePayload,
    canSubmitExternally: parsed.canSubmitExternally,

    // Three-State Reporting Fields
    status: stateMeta.status, // 'suspicious' | 'no_known_indicators' | 'unverified'
    statusLabel: stateMeta.label,
    statusSubtitle: stateMeta.subtitle,
    statusExplanation: stateMeta.explanation,

    // Compatibility & Classification Fields (strict, no fake 'REAL' claim on unverified content)
    verdict: stateMeta.status,
    badgeLabel: stateMeta.label.toUpperCase(),
    isSuspicious: stateMeta.status === 'suspicious',
    isUnverified: stateMeta.status === 'unverified',
    hasNoKnownIndicators: stateMeta.status === 'no_known_indicators',
    isInappropriate,
    isChildSafetyViolation,
    categoryKey,
    category,
    title,
    reason,
    indicators,
    safetyAdvice,
    technicalDetails,
    relatedContent,
    vtReport: vtReport || null,
    cloneAnalysis: cloneAndAd.cloneAnalysis,
    ageAnalysis: cloneAndAd.ageAnalysis,
    adAnalysis: cloneAndAd.adAnalysis,
    timestamp: new Date().toISOString(),
  };
}

// ── 8. QUICK TEST PRESETS ───────────────────────────────────────────────────
export const SAMPLE_QR_TESTS = [
  {
    id: 'sbi-phish',
    label: 'Clone Phishing URL',
    icon: '🎣',
    badge: 'LOCAL RULE: CLONE',
    tone: 'suspicious',
    payload: 'https://sbi-kyc-pan-update.tk/netbanking/login.html',
    description: 'Spoofed SBI keywords on a disposable .tk domain',
  },
  {
    id: 'upi-scam',
    label: 'Refund Bait UPI QR',
    icon: '💸',
    badge: 'LOCAL RULE: UPI LURE',
    tone: 'suspicious',
    payload: 'upi://pay?pa=electricity-bill-refund@okhdfcbank&pn=Electricity_Refund_Office&am=4999&cu=INR&tn=Electricity+Bill+Refund+Claim',
    description: 'Pay URI using refund language while requesting outbound debit',
  },
  {
    id: 'adult-qr',
    label: '18+ Adult Keyword URL',
    icon: '🔞',
    badge: 'LOCAL RULE: 18+ ADULT',
    tone: 'suspicious',
    payload: 'https://live-cam-girls.adult-dating.xyz/chat?age=18&room=private',
    description: 'URL containing adult & 18+ keywords flagged by local filter',
  },
  {
    id: 'gambling-qr',
    label: 'Betting Keyword URL',
    icon: '🎰',
    badge: 'LOCAL RULE: BETTING',
    tone: 'suspicious',
    payload: 'https://mahadev-online-book.satta-matka.live/deposit?bonus=5000',
    description: 'URL containing betting & Satta Matka keywords',
  },
  {
    id: 'challan-apk',
    label: 'Direct APK Download',
    icon: '⚠️',
    badge: 'LOCAL RULE: APK',
    tone: 'suspicious',
    payload: 'https://echallan-pay-traffic.parivahan-update.apk-download.com/traffic_challan.apk',
    description: 'Direct .apk executable link outside official app stores',
  },
  {
    id: 'child-trap',
    label: 'Free Robux Lure',
    icon: '🚸',
    badge: 'LOCAL RULE: MINOR LURE',
    tone: 'suspicious',
    payload: 'https://free-robux-generator.kids-coins.club/claim?diamonds=10000',
    description: 'Game currency giveaway lure targeting minors',
  },
  {
    id: 'unknown-url',
    label: 'Unknown Web QR',
    icon: '🌐',
    badge: 'TEST: UNVERIFIED',
    tone: 'unverified',
    payload: 'https://example.org/event-checkin?id=42',
    description: 'Unflagged URL that requires explicit external check to verify',
  },
  {
    id: 'private-upi',
    label: 'Standard UPI QR',
    icon: '💳',
    badge: 'PRIVATE PAYLOAD',
    tone: 'unverified',
    payload: 'upi://pay?pa=merchant.store@okaxis&pn=Local_Bookstore&cu=INR&tn=Invoice+Payment',
    description: 'Private UPI payment payload kept local and never sent to external APIs',
  },
];
