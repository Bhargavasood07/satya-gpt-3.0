/**
 * Local Offline Edge Heuristic Engine (Pattern matching only)
 * Operates 100% locally without external API calls or fabricated engine counts.
 */

import { analyzeCloneAndAdThreat } from './cloneAndAdDetector.js';

// Local Heuristic Signature Patterns
const OFFLINE_THREAT_PATTERNS = [
  { pattern: /sbi-kyc|pan-update|apk-install|lottery|free-coins|robux|bank-verify|aadhar-link/i, category: 'Phishing / Lure Keywords' },
  { pattern: /\.xyz$|\.tk$|\.top$|\.work$|\.cc$|\.fit$/i, category: 'High-Risk Disposable TLD' },
  { pattern: /http:\/\/192\.|http:\/\/10\.|http:\/\/172\.|http:\/\/localhost/i, category: 'Internal IP / Localhost Redirect' },
  { pattern: /disconnect|electricity.*bill|bill-update|power-cut|light-cut/i, category: 'Utility Disconnection Threat Pattern' },
  { pattern: /win ₹|won ₹|claim ₹|reward ₹|lucky draw|cash prize/i, category: 'Prize / Lottery Bait Pattern' },
  { pattern: /instant loan|no documentation loan|instant ₹\d+ credit|zero interest loan/i, category: 'Instant Loan Solicitation Pattern' },
  { pattern: /share otp|tell otp|verify otp|bank officer calling/i, category: 'OTP Solicitation Pattern' },
];

/**
 * Scan payload using local heuristics only.
 * Returns 'suspicious' if a local rule matches, otherwise 'unverified'.
 */
export const scanPayloadOffline = (payloadText = '', isChildMode = false) => {
  if (!payloadText || !String(payloadText).trim()) {
    return { success: false, status: 'unverified', error: 'Empty payload' };
  }

  const cleanText = String(payloadText).trim();

  // 1. Check Website Clones, 18+ Ads, and Malvertising heuristics
  const cloneAndAdReport = analyzeCloneAndAdThreat(cleanText, isChildMode);
  if (cloneAndAdReport.hasThreat) {
    return {
      success: true,
      isOffline: true,
      isRealApi: false,
      status: 'suspicious',
      verdictLabel: cloneAndAdReport.verdictLabel,
      category: cloneAndAdReport.primaryThreatType,
      reason: cloneAndAdReport.reason,
      indicators: cloneAndAdReport.indicators,
      cloneAnalysis: cloneAndAdReport.cloneAnalysis,
      ageAnalysis: cloneAndAdReport.ageAnalysis,
      adAnalysis: cloneAndAdReport.adAnalysis,
      localRulesChecked: OFFLINE_THREAT_PATTERNS.length + 3,
    };
  }

  for (let i = 0; i < OFFLINE_THREAT_PATTERNS.length; i++) {
    const item = OFFLINE_THREAT_PATTERNS[i];
    if (item.pattern.test(cleanText)) {
      return {
        success: true,
        isOffline: true,
        isRealApi: false,
        status: 'suspicious',
        category: item.category,
        reason: `Local heuristic rule matched: ${item.category}.`,
        indicators: [`Matched local pattern rule: ${item.category}`],
        localRulesChecked: OFFLINE_THREAT_PATTERNS.length + 3,
      };
    }
  }

  return {
    success: true,
    isOffline: true,
    isRealApi: false,
    status: 'unverified',
    category: 'Unverified',
    reason: 'No malicious patterns matched in local heuristic rules; external verification not performed.',
    indicators: [],
    localRulesChecked: OFFLINE_THREAT_PATTERNS.length + 3,
  };
};
