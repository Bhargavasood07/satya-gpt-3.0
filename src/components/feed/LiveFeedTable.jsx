import React from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { Camera, QrCode, Globe, Rss, Link as LinkIcon } from 'lucide-react';

const getSourceIcon = (source) => {
  switch (source?.toLowerCase()) {
    case 'camera':
      return <Camera size={14} className="text-[var(--accent)] shrink-0" />;
    case 'qr':
    case 'qrcode':
      return <QrCode size={14} className="text-amber-400 shrink-0" />;
    case 'link':
    case 'url':
      return <LinkIcon size={14} className="text-emerald-400 shrink-0" />;
    case 'web':
      return <Globe size={14} className="text-cyan-400 shrink-0" />;
    default:
      return <Rss size={14} className="text-[var(--text-muted)] shrink-0" />;
  }
};

const getStatusBadge = (event) => {
  const status = event.status || event.verdict;
  if (status === 'suspicious' || status === 'fake' || status === 'malicious') {
    return {
      label: event.isRealScan ? 'SUSPICIOUS' : 'SIMULATED FLAG',
      classes: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
      tone: 'rose',
    };
  }
  if (status === 'no_known_indicators') {
    return {
      label: 'NO INDICATORS',
      classes: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
      tone: 'emerald',
    };
  }
  if (status === 'unverified') {
    return {
      label: 'UNVERIFIED',
      classes: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
      tone: 'amber',
    };
  }
  return {
    label: event.isRealScan ? 'UNVERIFIED' : 'SIMULATED CLEAN',
    classes: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
    tone: 'emerald',
  };
};

const LiveFeedTable = ({ events = [], selectedEvent, onSelectEvent }) => {
  const { t } = useTranslation();

  return (
    <div className="w-full bg-[#131B2E] border border-[#27395C] rounded-xl overflow-hidden flex flex-col max-h-[500px] font-mono text-xs shadow-xl">
      <div className="overflow-x-auto overflow-y-auto">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 bg-[#0B0F19] z-10 border-b border-[#1E2D4A] text-[var(--text-muted)] text-[11px] uppercase tracking-wider">
            <tr>
              <th className="p-3 font-bold">{t('feed.timestamp', 'Time')}</th>
              <th className="p-3 font-bold">{t('feed.source', 'Origin')}</th>
              <th className="p-3 font-bold">{t('feed.preview', 'Payload Data')}</th>
              <th className="p-3 font-bold">{t('feed.verdict', 'Status')}</th>
              <th className="p-3 font-bold">Source Type</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E2D4A]/60">
            <AnimatePresence>
              {events.length === 0 ? (
                <tr>
                  <td colSpan="5" className="p-6 text-center text-[var(--text-muted)] italic font-mono text-xs">
                    {t('feed.noEvents', 'No incidents logged yet.')}
                  </td>
                </tr>
              ) : (
                events.map((event, index) => {
                  const isSelected = selectedEvent?.id === event.id;
                  const badge = getStatusBadge(event);
                  const timeFormatted =
                    event.timestamp instanceof Date
                      ? event.timestamp.toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                          hour12: false,
                        })
                      : String(event.timestamp);

                  return (
                    <motion.tr
                      key={event.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      onClick={() => onSelectEvent(event)}
                      className={`
                        cursor-pointer transition-colors border-l-4 font-mono text-xs
                        ${index % 2 === 0 ? 'bg-[#0B0F19]/40' : 'bg-transparent'}
                        ${
                          isSelected
                            ? 'bg-[#1C2A47] border-l-[var(--accent)] text-[var(--text-primary)]'
                            : 'border-l-transparent hover:bg-[#131B2E]'
                        }
                      `}
                    >
                      <td className="p-3 whitespace-nowrap text-[var(--text-muted)] text-[11px]">
                        {timeFormatted}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-bold uppercase text-[11px] text-[var(--text-secondary)]">
                          {getSourceIcon(event.source)}
                          <span>{event.source}</span>
                        </div>
                      </td>
                      <td className="p-3 max-w-[200px] sm:max-w-xs truncate text-[var(--text-primary)] font-mono text-[11px]">
                        {event.payload}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase border ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap text-[10.5px] text-[var(--text-muted)]">
                        {event.isRealScan
                          ? event.vtReport?.isRealApi
                            ? 'Local + Live VT'
                            : 'Local Check'
                          : 'Simulated Stream'}
                      </td>
                    </motion.tr>
                  );
                })
              )}
            </AnimatePresence>
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default React.memo(LiveFeedTable);
