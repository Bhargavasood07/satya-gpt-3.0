import React from 'react';
import { motion } from 'framer-motion';
import { Server, X, CheckCircle2, Lock } from 'lucide-react';

export default function ApiKeySettingsModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-md bg-[var(--bg-secondary)] border border-[var(--border-card)] rounded-2xl shadow-2xl overflow-hidden p-5 space-y-4 font-mono"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-card)] pb-3">
          <div className="flex items-center gap-2">
            <Server className="text-[var(--accent)]" size={20} />
            <h3 className="font-bold text-base text-[var(--text-primary)]">VirusTotal Backend Configuration</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[var(--bg-primary)] text-[var(--text-secondary)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-start gap-2">
          <Lock size={16} className="shrink-0 mt-0.5" />
          <span>
            API keys are never stored in browser <code>localStorage</code> or frontend bundles.
          </span>
        </div>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          External URL submissions run exclusively through the protected serverless route{' '}
          <code className="text-[var(--accent)]">/api/virustotal</code>. Configure{' '}
          <code className="text-amber-300">VT_API_KEY</code> (without a <code>VITE_</code> prefix) in your Vercel Project Environment Variables.
        </p>

        <div className="flex items-center justify-between pt-2 border-t border-[var(--border-card)]">
          <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-cyan-400" />
            <span>Protected Server-Side Endpoint</span>
          </span>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[var(--accent)] hover:bg-cyan-400 text-slate-950 font-bold rounded-lg text-xs transition-all cursor-pointer"
          >
            Done
          </button>
        </div>
      </motion.div>
    </div>
  );
}
