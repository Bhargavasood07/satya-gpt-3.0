import React from 'react';
import {
  ShieldAlert, Info, CheckCircle2, AlertTriangle, HelpCircle,
  ExternalLink, Globe, Baby, Megaphone
} from 'lucide-react';

export default function BlockTransparencyCard({ event }) {
  if (!event) return null;

  const status = event.status || (event.verdict === 'fake' || event.verdict === 'malicious' ? 'suspicious' : 'unverified');
  const isSuspicious = status === 'suspicious' || event.verdict === 'fake' || event.verdict === 'malicious';
  const isNoKnownIndicators = status === 'no_known_indicators';

  const vtReport = event.vtReport;
  const hasRealVt = Boolean(vtReport?.isRealApi && vtReport?.status === 'checked');
  const clone = event.cloneAnalysis || vtReport?.cloneAnalysis;
  const ageAd = event.ageAnalysis || vtReport?.ageAnalysis;
  const phishAd = event.adAnalysis || vtReport?.adAnalysis;

  const cardTheme = isSuspicious
    ? 'border-rose-500/50 bg-rose-950/20'
    : isNoKnownIndicators
    ? 'border-emerald-500/50 bg-emerald-950/20'
    : 'border-amber-500/50 bg-amber-950/15';

  const headerTitle = isSuspicious
    ? 'Suspicious: Known Threat Indicators Found'
    : isNoKnownIndicators
    ? 'No Known Indicators (Initial Checks Passed)'
    : 'Unverified (Insufficient Information)';

  return (
    <div className={`cyber-card p-4 rounded-xl border ${cardTheme} space-y-3 font-mono text-xs`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#1E2D4A] pb-2.5">
        <div className="flex items-center gap-2">
          {isSuspicious ? (
            <ShieldAlert size={18} className="text-rose-400 shrink-0" />
          ) : isNoKnownIndicators ? (
            <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
          ) : (
            <HelpCircle size={18} className="text-amber-400 shrink-0" />
          )}
          <span
            className={`font-bold uppercase tracking-wider text-xs ${
              isSuspicious ? 'text-rose-400' : isNoKnownIndicators ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {headerTitle}
          </span>
        </div>
        <span className="px-2 py-0.5 rounded bg-[#0B0F19] border border-[#27395C] text-[10px] text-[var(--text-muted)] font-bold shrink-0">
          {event.isRealScan ? 'SCAN AUDIT' : 'SIMULATED'}
        </span>
      </div>

      {/* Primary Payload Target */}
      <div className="bg-[#0B0F19] p-3 rounded-lg border border-[#1E2D4A] space-y-1">
        <div className="text-[10px] text-[var(--text-muted)] uppercase">Target Payload</div>
        <div className="font-bold text-[var(--text-primary)] break-all">{event.payload}</div>
      </div>

      {/* Website Clone Pattern Alert */}
      {clone?.isClone && (
        <div className="p-3 bg-rose-950/40 rounded-xl border border-rose-500/60 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-rose-300 text-[11px] uppercase tracking-wide">
              <Globe size={15} className="text-rose-400" />
              <span>Brand Impersonation Pattern Detected</span>
            </div>
            <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold text-[9px] border border-rose-500/40">
              LOCAL RULE
            </span>
          </div>

          <p className="text-[10.5px] text-rose-200/90 leading-relaxed">
            Domain matches keywords for <strong>{clone.brand}</strong> while the host is outside the official domain reference list.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[10px]">
            <div className="p-2 bg-[#0B0F19] rounded-lg border border-rose-500/30">
              <span className="text-rose-400 font-bold uppercase block mb-0.5">Flagged Host</span>
              <span className="text-[var(--text-primary)] font-mono break-all">{clone.spoofedDomain}</span>
            </div>
            {clone.officialDomain && clone.officialDomain !== 'Unknown / Unverified' && (
              <div className="p-2 bg-[#0B0F19] rounded-lg border border-emerald-500/30">
                <span className="text-emerald-400 font-bold uppercase block mb-0.5">Known Official Domain</span>
                <a
                  href={`https://${clone.officialDomain}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-300 hover:text-emerald-200 underline font-mono flex items-center gap-1"
                >
                  <span>{clone.officialDomain}</span>
                  <ExternalLink size={10} />
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 18+ / Minor Risk Rule */}
      {ageAd?.isAgeRestricted && (
        <div className="p-3 bg-amber-950/40 rounded-xl border border-amber-500/60 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-amber-300 text-[11px] uppercase tracking-wide">
              <Baby size={15} className="text-amber-400" />
              <span>18+ / Minor Safety Rule Triggered</span>
            </div>
            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[9px] border border-amber-500/40">
              AGE-RESTRICTED
            </span>
          </div>
          <p className="text-[10.5px] text-amber-200/90 leading-relaxed">{ageAd.reason}</p>
        </div>
      )}

      {/* Malvertising Hook Rule */}
      {phishAd?.isPhishingAd && (
        <div className="p-3 bg-cyan-950/40 rounded-xl border border-cyan-500/60 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-cyan-300 text-[11px] uppercase tracking-wide">
              <Megaphone size={15} className="text-cyan-400" />
              <span>Suspicious Ad / Lure Pattern</span>
            </div>
          </div>
          <p className="text-[10.5px] text-cyan-200/90 leading-relaxed">{phishAd.reason}</p>
        </div>
      )}

      {/* Explanation & Verification Summary */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-[var(--text-secondary)] font-bold text-[11px]">
          <Info size={14} className="text-[var(--accent)]" />
          <span>Assessment Summary</span>
        </div>

        <div className="p-3 bg-[#0B0F19] rounded-lg border border-[#1E2D4A] text-[var(--text-primary)] leading-relaxed space-y-2">
          <p className="text-[11px]">{event.verdictReason}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-[#1E2D4A]">
            <div className="p-2 bg-[#131B2E] rounded border border-[#27395C]">
              <div className="text-[10px] text-[var(--text-muted)]">Category</div>
              <div className={`text-[11px] font-bold ${isSuspicious ? 'text-rose-400' : 'text-amber-300'}`}>
                {event.inappropriateAnalysis?.category || event.verdictLabel || 'Unverified'}
              </div>
            </div>
            <div className="p-2 bg-[#131B2E] rounded border border-[#27395C]">
              <div className="text-[10px] text-[var(--text-muted)]">External Threat Check</div>
              <div className="text-[11px] font-bold text-cyan-300">
                {hasRealVt
                  ? `${vtReport.flaggedCount ?? vtReport.maliciousCount} / ${vtReport.totalEngines} VirusTotal Flagged`
                  : vtReport?.status === 'unavailable'
                  ? 'Unavailable'
                  : 'Not checked'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Indicators */}
      {event.indicators && event.indicators.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[10px] text-[var(--text-muted)] uppercase font-bold">Recorded Indicators</div>
          <div className="space-y-1">
            {event.indicators.map((ind, idx) => (
              <div
                key={idx}
                className={`flex items-center gap-2 p-1.5 bg-[#0B0F19] rounded border border-[#1E2D4A] text-[11px] ${
                  isSuspicious ? 'text-rose-300' : 'text-slate-300'
                }`}
              >
                <AlertTriangle size={12} className="text-amber-400 shrink-0" />
                <span>{ind}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
