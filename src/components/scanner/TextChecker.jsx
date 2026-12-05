import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, Sparkles, MessageSquare, ShieldAlert, HelpCircle, Lock } from 'lucide-react';
import { detectInappropriateContent } from '../../services/inappropriateContentDetector';
import { useChildMode } from '../../context/ChildModeContext';

export default function TextChecker({ onScanResult }) {
  const { t, i18n } = useTranslation();
  const isHindi = i18n.language?.startsWith('hi');
  const { isChildMode } = useChildMode();
  const [textInput, setTextInput] = useState('');
  const [localReport, setLocalReport] = useState(null);

  const samples = [
    {
      label: t('satyaGpt.sampleKycSms', 'Suspicious SBI KYC SMS Alert'),
      value: isHindi
        ? 'प्रिय ग्राहक, आपका SBI YONO खाता आज ब्लॉक हो जाएगा। कृपया तुरंत पैन कार्ड अपडेट करें: http://sbi-kyc-verify99.tk'
        : 'Dear Customer, your SBI YONO Account will be blocked today. Please update your PAN immediately: http://sbi-kyc-verify99.tk',
    },
    {
      label: t('satyaGpt.sampleGamingScam', 'Game Currency Lure SMS'),
      value: isHindi
        ? 'बधाई हो! 5,000 फ्री रोबक्स / फ्री फायर डायमंड तुरंत पाने के लिए यहां क्लिक करें! अपना पासवर्ड दर्ज करें: http://free-robux.xyz'
        : 'Congratulations Kid! Click here to claim 5,000 FREE ROBUX / Free Fire Diamonds instantly! Enter your password: http://free-robux.xyz',
    },
    {
      label: t('satyaGpt.sampleElectricitySms', 'Electricity Power Cut Threat SMS'),
      value: isHindi
        ? 'प्रिय उपभोक्ता, बिल जमा न होने के कारण आज रात 9:30 बजे आपकी बिजली काट दी जाएगी। तुरंत बिजली अधिकारी से संपर्क करें।'
        : 'Dear consumer, your electricity power will be disconnected at 9:30 PM tonight due to unpaid bill. Call officer immediately at 9876543210',
    },
  ];

  // Messages are analyzed strictly locally — never sent to VirusTotal or external APIs
  const handleVerifyLocal = (textToTest) => {
    const txt = (textToTest ?? textInput).trim();
    if (!txt) return;

    const report = detectInappropriateContent(txt, { isChildMode, vtReport: null });
    setLocalReport(report);

    if (onScanResult) {
      onScanResult(txt, 'text', null);
    }
  };

  return (
    <div className="space-y-4 font-mono">
      {/* Textarea Input Box */}
      <div className="relative">
        <textarea
          rows={3}
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder={t('satyaGpt.inputPlaceholderText', 'Paste SMS, WhatsApp message, or email text for local inspection...')}
          className="w-full p-3.5 bg-[var(--surface-raised)] border border-[var(--border-default)] rounded-xl text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary-glow)] transition-all resize-none shadow-inner break-words"
        />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-2 w-full">
          <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 min-w-0 break-words">
            <Lock size={12} className="shrink-0 text-emerald-400" />
            <span>
              {isHindi
                ? 'स्थानीय नियम विश्लेषण (निजी संदेश कभी बाहर नहीं भेजे जाते)'
                : 'Local pattern rules only (private messages stay on your device)'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => handleVerifyLocal()}
            disabled={!textInput.trim()}
            className="w-full sm:w-auto px-4 py-2 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 shadow-lg cursor-pointer shrink-0"
          >
            <Search size={14} className="shrink-0" />
            <span>{isHindi ? 'संदेश जांचें' : 'Check Message Locally'}</span>
          </button>
        </div>
      </div>

      {/* Inline Local Analysis Summary */}
      {localReport && (
        <div className="p-3.5 rounded-xl bg-[var(--surface-raised)] border border-[var(--border-default)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {localReport.status === 'suspicious' ? (
                <ShieldAlert size={18} className="text-rose-400 shrink-0" />
              ) : (
                <HelpCircle size={18} className="text-amber-400 shrink-0" />
              )}
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                  localReport.status === 'suspicious'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                }`}
              >
                {localReport.statusLabel} — {localReport.statusSubtitle}
              </span>
            </div>

            <span className="text-[10px] text-[var(--text-muted)] flex items-center gap-1">
              <MessageSquare size={11} />
              <span>Local Text Inspection</span>
            </span>
          </div>

          <p className="text-xs text-[var(--text-primary)]">{localReport.statusExplanation}</p>
          <p className="text-[11px] text-[var(--text-secondary)]">{localReport.reason}</p>

          {localReport.indicators?.length > 0 && (
            <ul className="space-y-1 text-[11px] text-[var(--text-secondary)]">
              {localReport.indicators.map((ind, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="text-rose-400">•</span>
                  <span>{ind}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Quick Example Samples */}
      <div className="space-y-2">
        <div className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5 font-medium">
          <Sparkles size={13} className="text-[var(--amber-500)]" />
          <span>{t('satyaGpt.quickExamples', 'Try Sample Messages:')}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {samples.map((s, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setTextInput(s.value);
                handleVerifyLocal(s.value);
              }}
              className="text-xs px-3 py-2 rounded-xl bg-[var(--surface-raised)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--primary)] hover:bg-[var(--surface-overlay)] transition-all text-left flex flex-col gap-1 cursor-pointer group shadow-sm w-full min-w-0 overflow-hidden"
            >
              <span className="font-bold text-[var(--text-primary)] text-[11px] group-hover:text-[var(--cyan-400)] transition-colors break-words">
                {s.label}
              </span>
              <span className="text-[10px] text-[var(--text-muted)] line-clamp-2 font-mono break-words">
                {s.value}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
