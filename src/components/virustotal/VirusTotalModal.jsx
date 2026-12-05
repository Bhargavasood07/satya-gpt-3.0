import React from 'react';
import { motion } from 'framer-motion';
import { X, ExternalLink, ShieldCheck, ShieldAlert, HelpCircle, Server } from 'lucide-react';

export default function VirusTotalModal({ vtResult, onClose, onOpenSettings }) {
  const isRealChecked = Boolean(vtResult?.isRealApi && vtResult?.status === 'checked');
  const flaggedCount = isRealChecked
    ? Number(vtResult.flaggedCount ?? (Number(vtResult.maliciousCount || 0) + Number(vtResult.suspiciousCount || 0)))
    : 0;
  const isThreat = isRealChecked && flaggedCount > 0;
  const vendors = Array.isArray(vtResult?.vendors) ? vtResult.vendors : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-2xl bg-[var(--bg-secondary)] border border-[var(--border-card)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-card)] bg-[var(--bg-card)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-500/20 border border-blue-400/40 flex items-center justify-center text-blue-400">
              <Server size={18} />
            </div>
            <div>
              <h3 className="font-bold text-base text-[var(--text-primary)]">VirusTotal v3 Intelligence Report</h3>
              <p className="text-xs text-[var(--text-muted)] font-mono break-all">
                {vtResult?.payload || 'Not checked'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 md:p-6 space-y-5 overflow-y-auto flex-1">
          {isRealChecked ? (
            <>
              <div
                className={`p-4 rounded-xl border flex flex-col md:flex-row items-center justify-between gap-4 ${
                  isThreat ? 'bg-rose-950/40 border-rose-500/50' : 'bg-emerald-950/40 border-emerald-500/50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-lg ${
                      isThreat ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400'
                    }`}
                  >
                    {isThreat ? <ShieldAlert size={28} /> : <ShieldCheck size={28} />}
                  </div>
                  <div>
                    <h4 className="font-bold text-lg text-[var(--text-primary)]">
                      {isThreat ? 'Suspicious: Flagged by VirusTotal' : 'No Known Indicators on VirusTotal'}
                    </h4>
                    <p className="text-xs text-[var(--text-secondary)] font-mono">
                      {vtResult.maliciousCount} malicious, {vtResult.suspiciousCount} suspicious across {vtResult.totalEngines} engines.{' '}
                      {!isThreat && 'This does not guarantee safety.'}
                    </p>
                  </div>
                </div>

                {vtResult.permalink && (
                  <a
                    href={vtResult.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 bg-[var(--accent)] hover:bg-cyan-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 transition-all shadow-md shrink-0"
                  >
                    <span>View on VirusTotal</span>
                    <ExternalLink size={14} />
                  </a>
                )}
              </div>

              {/* Actual Counts */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-[var(--bg-card)] p-3 rounded-xl border border-[var(--border-card)] text-center">
                  <div className="text-xs text-[var(--text-muted)]">Malicious</div>
                  <div className="text-lg font-bold font-mono text-rose-400">{vtResult.maliciousCount}</div>
                </div>
                <div className="bg-[var(--bg-card)] p-3 rounded-xl border border-[var(--border-card)] text-center">
                  <div className="text-xs text-[var(--text-muted)]">Suspicious</div>
                  <div className="text-lg font-bold font-mono text-amber-400">{vtResult.suspiciousCount}</div>
                </div>
                <div className="bg-[var(--bg-card)] p-3 rounded-xl border border-[var(--border-card)] text-center">
                  <div className="text-xs text-[var(--text-muted)]">Harmless</div>
                  <div className="text-lg font-bold font-mono text-emerald-400">{vtResult.harmlessCount}</div>
                </div>
                <div className="bg-[var(--bg-card)] p-3 rounded-xl border border-[var(--border-card)] text-center">
                  <div className="text-xs text-[var(--text-muted)]">Undetected</div>
                  <div className="text-lg font-bold font-mono text-[var(--text-primary)]">{vtResult.undetectedCount ?? 'Not checked'}</div>
                </div>
              </div>

              {/* Vendors Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
                  <span>Vendor Results Returned ({vendors.length})</span>
                  <span className="text-[var(--text-muted)] font-mono">/api/virustotal</span>
                </div>

                <div className="bg-[var(--bg-primary)] border border-[var(--border-card)] rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg-card)] sticky top-0 border-b border-[var(--border-color)] text-[var(--text-muted)] font-mono">
                      <tr>
                        <th className="p-2.5">Security Vendor</th>
                        <th className="p-2.5">Category</th>
                        <th className="p-2.5">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-color)] font-mono">
                      {vendors.map((vendor, idx) => {
                        const isFlagged = vendor.category === 'malicious' || vendor.category === 'suspicious';
                        return (
                          <tr key={idx} className="hover:bg-[var(--bg-card-hover)]">
                            <td className="p-2.5 font-semibold text-[var(--text-primary)]">{vendor.name}</td>
                            <td className="p-2.5">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${
                                  isFlagged
                                    ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                                    : 'bg-slate-500/20 text-slate-300 border border-slate-500/30'
                                }`}
                              >
                                {vendor.category}
                              </span>
                            </td>
                            <td className="p-2.5 text-[var(--text-secondary)]">{vendor.result}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="p-5 rounded-xl border border-amber-500/40 bg-amber-950/20 space-y-3 text-center">
              <HelpCircle size={32} className="text-amber-400 mx-auto" />
              <h4 className="font-bold text-base text-[var(--text-primary)]">
                External VirusTotal Verification: {vtResult?.status === 'unavailable' ? 'Unavailable' : 'Not Checked'}
              </h4>
              <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
                {vtResult?.error
                  ? vtResult.error
                  : 'No external VirusTotal lookup has been run for this item. External submission requires an explicit click on public HTTP/HTTPS URLs and a configured server-side VT_API_KEY.'}
              </p>
            </div>
          )}

          {/* Footer Note */}
          <div className="flex items-center justify-between p-3 bg-[var(--bg-card)] border border-[var(--border-card)] rounded-xl text-xs text-[var(--text-secondary)]">
            <div className="flex items-center gap-2">
              <Server size={16} className="text-[var(--accent)]" />
              <span>
                {isRealChecked
                  ? 'Results fetched live via protected /api/virustotal backend.'
                  : 'Protected backend lookup via /api/virustotal (VT_API_KEY).'}
              </span>
            </div>
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="text-[var(--accent)] hover:underline font-semibold cursor-pointer"
              >
                Backend Info
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
