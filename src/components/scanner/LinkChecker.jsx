import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Link, Search, Sparkles, ShieldAlert, CheckCircle2, HelpCircle,
  Globe, Loader2, ExternalLink
} from 'lucide-react';
import {
  checkUrlWithVirusTotal,
  isSubmittableHttpUrl,
} from '../../services/virusTotalService';
import { detectInappropriateContent } from '../../services/inappropriateContentDetector';
import { useChildMode } from '../../context/ChildModeContext';

export default function LinkChecker({ onScanResult }) {
  const { t } = useTranslation();
  const { isChildMode } = useChildMode();
  const [urlInput, setUrlInput] = useState('');
  const [localReport, setLocalReport] = useState(null);
  const [vtResult, setVtResult] = useState(null);
  const [isCheckingExternal, setIsCheckingExternal] = useState(false);
  const [externalProgress, setExternalProgress] = useState('');

  const samples = [
    { label: 'Suspicious Clone Pattern', value: 'http://sbi.co.in.kyc-verify-portal.tk/login' },
    { label: 'Suspicious 18+ Betting Pattern', value: 'http://teenpatti-18plus-realcash-casino.xyz/play?ad=mobile_game' },
    { label: 'Test Unknown Public URL', value: 'https://example.org/promo-check' },
    { label: 'Known SBI Domain String', value: 'https://www.sbi.co.in/portal/web/home' },
  ];

  // Local check only — never auto-submits URL externally
  const handleVerifyLocal = (urlToTest) => {
    const raw = (urlToTest ?? urlInput).trim();
    if (!raw) return;

    setVtResult(null);
    setExternalProgress('');

    const report = detectInappropriateContent(raw, { isChildMode, vtReport: null });
    setLocalReport(report);

    if (onScanResult) {
      onScanResult(raw, 'link', null);
    }
  };

  // Optional consented external check via protected /api/virustotal
  const handleSubmitToVirusTotal = async () => {
    const raw = (localReport?.rawPayload || urlInput).trim();
    if (!isSubmittableHttpUrl(raw) || isCheckingExternal) return;

    setIsCheckingExternal(true);
    setExternalProgress('Submitting URL to /api/virustotal...');

    try {
      const vtReport = await checkUrlWithVirusTotal(raw, {
        onProgress: (stage) => {
          if (stage === 'submitting') setExternalProgress('Submitting URL to VirusTotal...');
          if (stage === 'polling') setExternalProgress('Waiting for VirusTotal analysis result...');
        },
      });
      setVtResult(vtReport);

      const updatedReport = detectInappropriateContent(raw, { isChildMode, vtReport });
      setLocalReport(updatedReport);

      if (onScanResult && vtReport?.isRealApi) {
        onScanResult(raw, 'link', vtReport);
      }
    } catch {
      const failedReport = {
        success: false,
        status: 'unavailable',
        isRealApi: false,
        payload: raw,
        verdict: 'unverified',
        error: 'External VirusTotal check failed.',
      };
      setVtResult(failedReport);
      setLocalReport(detectInappropriateContent(raw, { isChildMode, vtReport: failedReport }));
    } finally {
      setIsCheckingExternal(false);
      setExternalProgress('');
    }
  };

  return (
    <div className="space-y-4 font-mono">
      {/* URL Input Box */}
      <div className="relative flex flex-col sm:block gap-2">
        <div className="relative w-full">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
            <Link className="h-5 w-5 text-[var(--cyan-500)]" />
          </div>
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={t('satyaGpt.inputPlaceholderUrl', 'Paste URL or link to inspect locally (e.g. https://...)')}
            className="w-full pl-11 pr-4 sm:pr-40 py-3.5 bg-[var(--surface-raised)] border border-[var(--border-default)] rounded-xl text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary-glow)] transition-all shadow-inner break-all"
            onKeyDown={(e) => e.key === 'Enter' && handleVerifyLocal()}
          />
          <button
            type="button"
            onClick={() => handleVerifyLocal()}
            disabled={!urlInput.trim()}
            className="hidden sm:flex absolute right-2 top-2 bottom-2 px-4 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold rounded-lg text-xs items-center gap-1.5 transition-all disabled:opacity-40 shadow-lg cursor-pointer"
          >
            <Search size={14} className="shrink-0" />
            <span>Check Locally</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => handleVerifyLocal()}
          disabled={!urlInput.trim()}
          className="sm:hidden w-full py-3 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 shadow-lg cursor-pointer"
        >
          <Search size={14} className="shrink-0" />
          <span>Check Locally</span>
        </button>
      </div>

      {/* Inline Three-State Result & Privacy Consent Card */}
      {localReport && (
        <div className="p-3.5 rounded-xl bg-[var(--surface-raised)] border border-[var(--border-default)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {localReport.status === 'suspicious' ? (
                <ShieldAlert size={18} className="text-rose-400 shrink-0" />
              ) : localReport.status === 'no_known_indicators' ? (
                <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
              ) : (
                <HelpCircle size={18} className="text-amber-400 shrink-0" />
              )}
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                  localReport.status === 'suspicious'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    : localReport.status === 'no_known_indicators'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                }`}
              >
                {localReport.statusLabel} — {localReport.statusSubtitle}
              </span>
            </div>

            <span className="text-[10px] text-[var(--text-muted)]">
              External Check:{' '}
              {vtResult?.isRealApi
                ? `${vtResult.flaggedCount}/${vtResult.totalEngines} Flagged`
                : vtResult?.status === 'unavailable'
                ? 'Unavailable'
                : 'Not checked'}
            </span>
          </div>

          <p className="text-xs text-[var(--text-primary)]">{localReport.statusExplanation}</p>
          <p className="text-[11px] text-[var(--text-secondary)]">{localReport.reason}</p>

          {localReport.indicators?.length > 0 && (
            <ul className="space-y-1 text-[11px] text-[var(--text-secondary)]">
              {localReport.indicators.map((ind, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="text-[var(--accent)]">•</span>
                  <span>{ind}</span>
                </li>
              ))}
            </ul>
          )}

          {/* Optional Consent Prompt for VirusTotal Submission */}
          {localReport.canSubmitExternally ? (
            <div className="p-2.5 rounded-lg bg-[#0B0F19] border border-[#1E2D4A] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5 text-[10.5px]">
                <div className="font-bold text-cyan-300">External Lookup Requires Your Consent</div>
                <div className="text-[var(--text-muted)]">
                  VirusTotal warns that submitted URLs may be added to its public dataset.
                </div>
                {vtResult?.error && (
                  <div className="text-amber-300 font-semibold">{vtResult.error}</div>
                )}
                {isCheckingExternal && externalProgress && (
                  <div className="text-cyan-400 flex items-center gap-1">
                    <Loader2 size={11} className="animate-spin" />
                    <span>{externalProgress}</span>
                  </div>
                )}
              </div>

              {!vtResult?.isRealApi ? (
                <button
                  type="button"
                  onClick={handleSubmitToVirusTotal}
                  disabled={isCheckingExternal}
                  className="px-3 py-1.5 bg-[var(--accent)] hover:bg-cyan-400 text-slate-950 font-bold rounded-lg text-[11px] flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isCheckingExternal ? <Loader2 size={12} className="animate-spin" /> : <Globe size={12} />}
                  <span>{isCheckingExternal ? 'Checking...' : 'Submit URL to VirusTotal'}</span>
                </button>
              ) : (
                vtResult.permalink && (
                  <a
                    href={vtResult.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0"
                  >
                    <span>VirusTotal Report</span>
                    <ExternalLink size={11} />
                  </a>
                )
              )}
            </div>
          ) : (
            <div className="text-[10.5px] text-[var(--text-muted)] bg-[#0B0F19] p-2 rounded border border-[#1E2D4A]">
              External lookup unavailable: only explicit public http:// or https:// URLs can be checked externally.
            </div>
          )}
        </div>
      )}

      {/* Quick Example Samples */}
      <div className="space-y-2">
        <div className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 font-medium">
          <Sparkles size={13} className="text-[var(--amber-500)]" />
          <span>{t('satyaGpt.quickExamples', 'Try Local Check Samples:')}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {samples.map((s, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setUrlInput(s.value);
                handleVerifyLocal(s.value);
              }}
              className="text-xs px-3 py-2 rounded-xl bg-[var(--surface-raised)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--primary)] hover:bg-[var(--surface-overlay)] transition-all text-left flex flex-col gap-1 cursor-pointer group shadow-sm w-full min-w-0 overflow-hidden"
            >
              <span className="font-bold text-[var(--text-primary)] text-[11px] group-hover:text-[var(--cyan-400)] transition-colors break-words">
                {s.label}
              </span>
              <span className="text-[10px] text-[var(--text-muted)] break-all font-mono">
                {s.value}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
