import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import {
  ShieldCheck, ShieldAlert, AlertTriangle, HelpCircle, X,
  CheckCircle2, FileText, Volume2
} from 'lucide-react';
import VirusTotalBadge from '../virustotal/VirusTotalBadge';
import VirusTotalModal from '../virustotal/VirusTotalModal';
import ApiKeySettingsModal from '../settings/ApiKeySettingsModal';
import BlockTransparencyCard from './BlockTransparencyCard';
import WhatsAppShareButton from '../common/WhatsAppShareButton';
import CyberComplaintGeneratorModal from '../common/CyberComplaintGeneratorModal';
import { speakVoiceAlert } from '../../services/voiceAlertService';

const CircularRiskScore = ({ score }) => {
  let color = 'var(--safe)';
  if (score > 40) color = 'var(--accent)';
  if (score > 75) color = 'var(--threat)';

  return (
    <div className="relative w-24 h-24 mx-auto mb-4 flex items-center justify-center font-mono">
      <svg className="w-full h-full transform -rotate-90 absolute top-0 left-0" viewBox="0 0 36 36">
        <path
          className="text-[var(--bg-primary)]"
          strokeWidth="3"
          stroke="currentColor"
          fill="none"
          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
        />
        <path
          className="transition-all duration-1000 ease-out"
          strokeDasharray={`${score}, 100`}
          strokeWidth="3"
          stroke="currentColor"
          fill="none"
          strokeLinecap="round"
          style={{ color }}
          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
        />
      </svg>
      <div className="text-2xl font-bold" style={{ color }}>{score}</div>
    </div>
  );
};

const DeepDivePanel = ({ event, onClose }) => {
  const { t, i18n } = useTranslation();
  const [showVtModal, setShowVtModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showComplaintModal, setShowComplaintModal] = useState(false);
  const [actionFeedback, setActionFeedback] = useState(null);

  const status = event?.status || (event?.verdict === 'fake' || event?.verdict === 'malicious' ? 'suspicious' : 'unverified');
  const isSuspicious = status === 'suspicious' || event?.verdict === 'fake' || event?.verdict === 'malicious';
  const isNoKnownIndicators = status === 'no_known_indicators';
  const isHindi = i18n.language && i18n.language.startsWith('hi');

  useEffect(() => {
    if (event?.status || event?.verdict) {
      speakVoiceAlert(event.status || event.verdict, isHindi);
    }
  }, [event, isHindi]);

  const handleReplayVoice = () => {
    if (event?.status || event?.verdict) {
      speakVoiceAlert(event.status || event.verdict, isHindi);
    }
  };

  const handleMarkReviewed = () => {
    if (event) {
      event.reviewed = true;
    }
    setActionFeedback('Marked as reviewed by operator.');
    setTimeout(() => {
      setActionFeedback(null);
      if (onClose) onClose();
    }, 1200);
  };

  const handleEscalate = () => {
    setActionFeedback('Opening National Cyber Crime Portal...');
    window.open('https://cybercrime.gov.in', '_blank', 'noopener,noreferrer');
    setTimeout(() => {
      setActionFeedback(null);
    }, 2000);
  };

  // Never fabricate fallback VirusTotal engine data
  const vtResult = event?.vtReport || null;

  return (
    <>
      <motion.div
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', damping: 30, stiffness: 300 }}
        className="fixed right-0 top-0 h-full w-full sm:w-96 lg:w-[450px] bg-[#131B2E] border-l border-[#27395C] z-50 shadow-2xl flex flex-col font-mono text-slate-200 cyber-bracket cyber-network-grid"
      >
        <div className="cyber-scan-glow" />
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-[#1E2D4A] bg-[#0B0F19]">
          <div className="flex flex-col">
            <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider">
              {t('deepDive.title', 'Threat Analysis Details')}
            </h2>
            <span className="text-[10px] text-[var(--text-muted)]">ID: {event?.id}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close threat details panel"
            className="p-1.5 rounded-lg bg-[#131B2E] hover:bg-rose-500/20 border border-[#27395C] text-slate-300 hover:text-rose-400 transition-all flex items-center gap-1 text-xs font-bold cursor-pointer"
          >
            <span>CLOSE</span>
            <X size={16} />
          </button>
        </div>

        {/* Action Feedback Banner */}
        {actionFeedback && (
          <div className="p-3 bg-emerald-500/20 border-b border-emerald-500/40 text-emerald-300 text-xs font-bold text-center flex items-center justify-center gap-2">
            <CheckCircle2 size={16} />
            <span>{actionFeedback}</span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          <BlockTransparencyCard event={event} />

          {/* Status Banner with Voice TTS Replay Button */}
          <div
            className={`relative p-4 rounded-xl flex flex-col items-center justify-center text-center ${
              isSuspicious
                ? 'bg-rose-950/40 border border-rose-500/50'
                : isNoKnownIndicators
                ? 'bg-emerald-950/40 border border-emerald-500/50'
                : 'bg-amber-950/30 border border-amber-500/50'
            }`}
          >
            <button
              type="button"
              onClick={handleReplayVoice}
              className="absolute top-2.5 right-2.5 px-2 py-1 rounded bg-[#0B0F19] hover:bg-black border border-[#27395C] text-[10px] font-bold text-amber-300 flex items-center gap-1 transition-all cursor-pointer"
              title="Speak Voice Alert"
            >
              <Volume2 size={13} className="text-amber-400" />
              <span>Voice Alert</span>
            </button>

            {isSuspicious ? (
              <ShieldAlert size={40} className="text-rose-400 mb-2" />
            ) : isNoKnownIndicators ? (
              <ShieldCheck size={40} className="text-emerald-400 mb-2" />
            ) : (
              <HelpCircle size={40} className="text-amber-400 mb-2" />
            )}
            <div className="text-base font-extrabold text-slate-100 uppercase tracking-wider">
              {event?.verdictLabel || (isSuspicious ? 'SUSPICIOUS' : isNoKnownIndicators ? 'NO KNOWN INDICATORS' : 'UNVERIFIED')}
            </div>
            {event?.statusExplanation && (
              <p className="text-[11px] text-slate-300 mt-1">{event.statusExplanation}</p>
            )}
          </div>

          {/* Honest VirusTotal v3 Inspection Badge (No fake engines or fallback vendors) */}
          <div className="space-y-1">
            <div className="text-[11px] font-bold text-[var(--text-muted)]">External VirusTotal v3 Inspection:</div>
            <VirusTotalBadge vtResult={vtResult} onClick={() => setShowVtModal(true)} />
          </div>

          {/* Render numeric score gauge ONLY for legacy simulated feed items that carry one */}
          {typeof event?.riskScore === 'number' && !event?.isRealScan && (
            <div className="bg-[#0B0F19] p-4 rounded-xl border border-[#27395C]">
              <h3 className="text-xs font-bold text-[var(--text-muted)] uppercase mb-3 text-center">
                {t('deepDive.riskScore', 'Simulated Stream Score')}
              </h3>
              <CircularRiskScore score={event.riskScore} />
            </div>
          )}

          {/* Share & Complaint Tools */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-[#0B0F19] border border-[#27395C] rounded-xl">
            <WhatsAppShareButton payload={event?.payload} verdict={event?.verdict} />

            <button
              type="button"
              onClick={() => setShowComplaintModal(true)}
              className="px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
            >
              <FileText size={14} />
              <span>Generate Police PDF</span>
            </button>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="p-4 border-t border-[#1E2D4A] bg-[#0B0F19] flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleMarkReviewed}
            className="flex-1 min-w-[100px] flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold border border-emerald-500/50 text-emerald-400 bg-emerald-500/10 rounded-xl hover:bg-emerald-500/20 transition-all shadow-md cursor-pointer"
          >
            <CheckCircle2 size={15} />
            <span>Mark Reviewed</span>
          </button>

          <button
            type="button"
            onClick={handleEscalate}
            className="flex-1 min-w-[100px] flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold border border-amber-500/50 text-amber-300 bg-amber-500/10 rounded-xl hover:bg-amber-500/20 transition-all shadow-md cursor-pointer"
          >
            <AlertTriangle size={15} />
            <span>Escalate (1930)</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-w-[100px] flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white rounded-xl transition-all shadow-md cursor-pointer"
          >
            <X size={15} />
            <span>Close</span>
          </button>
        </div>
      </motion.div>

      {showComplaintModal && (
        <CyberComplaintGeneratorModal
          threatPayload={event?.payload}
          onClose={() => setShowComplaintModal(false)}
        />
      )}

      {showVtModal && (
        <VirusTotalModal
          vtResult={vtResult}
          onClose={() => setShowVtModal(false)}
          onOpenSettings={() => {
            setShowVtModal(false);
            setShowSettingsModal(true);
          }}
        />
      )}

      {showSettingsModal && (
        <ApiKeySettingsModal
          isOpen={showSettingsModal}
          onClose={() => setShowSettingsModal(false)}
        />
      )}
    </>
  );
};

export default DeepDivePanel;
