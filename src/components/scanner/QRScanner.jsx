import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  QrCode, Upload, CheckCircle2, ShieldAlert, Activity,
  RefreshCw, Copy, Check, AlertTriangle, ExternalLink, PhoneCall,
  Camera, SwitchCamera, Sparkles, AlertOctagon, HelpCircle,
  FileText, Wifi, CreditCard, Link2, Shield,
  Globe, Server, Info, Loader2, Lock, VideoOff
} from 'lucide-react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  checkUrlWithVirusTotal,
  isSubmittableHttpUrl,
} from '../../services/virusTotalService';
import {
  detectInappropriateContent,
  SAMPLE_QR_TESTS,
} from '../../services/inappropriateContentDetector';
import { useChildMode } from '../../context/ChildModeContext';

const QR_READER_OPTIONS = {
  formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
  useBarCodeDetectorIfSupported: true,
  verbose: false,
};

/**
 * Downscales oversized smartphone/camera images to <=900px before QR decoding,
 * cutting decode latency from seconds to ~50-150ms.
 */
async function downscaleImageForFastQr(file, maxEdge = 900) {
  try {
    if (file.size <= 160 * 1024) return file;
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = objectUrl;
      });
      const longest = Math.max(img.width, img.height);
      if (!longest || longest <= maxEdge) return file;

      const scale = maxEdge / longest;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.drawImage(img, 0, 0, w, h);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return file;
      return new File([blob], 'qr-scaled.png', { type: 'image/png' });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}

const QRScanner = ({ onScanResult }) => {
  const { i18n } = useTranslation();
  const isHindi = i18n.language?.startsWith('hi');
  const { isChildMode } = useChildMode();

  // Scanner lifecycle & UI states
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [analysisReport, setAnalysisReport] = useState(null);
  const [vtAnalysis, setVtAnalysis] = useState(null);
  const [isCheckingExternal, setIsCheckingExternal] = useState(false);
  const [externalProgress, setExternalProgress] = useState('');
  const [statusText, setStatusText] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [scanMode, setScanMode] = useState('camera'); // 'camera' | 'upload'
  const [cameraError, setCameraError] = useState('');
  const [availableCameras, setAvailableCameras] = useState([]);
  const [activeCameraIndex, setActiveCameraIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [uploadedPreview, setUploadedPreview] = useState(null);
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'perimeter' | 'related' | 'threats'

  const html5QrCodeRef = useRef(null);
  const fileInputRef = useRef(null);
  const previewObjectUrlRef = useRef(null);
  const isStoppingRef = useRef(false);
  const handledScanRef = useRef(false);
  const isMountedRef = useRef(true);

  const revokePreviewUrl = useCallback(() => {
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current);
      previewObjectUrlRef.current = null;
    }
  }, []);

  const playScanBeep = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {
      // Audio playback blocked by browser autoplay policy
    }
  }, []);

  // Safe scanner teardown — returns immediately if already idle
  const safeStopScanner = useCallback(async () => {
    const scanner = html5QrCodeRef.current;
    if (!scanner) {
      if (isMountedRef.current) setIsScanning(false);
      return;
    }
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;

    try {
      if (scanner.isScanning) {
        await scanner.stop();
      }
      try {
        scanner.clear();
      } catch {
        // Ignore clear errors if DOM container is already clean
      }
    } catch (err) {
      console.warn('QR scanner teardown status:', err?.message || err);
    } finally {
      html5QrCodeRef.current = null;
      if (isMountedRef.current) {
        setIsScanning(false);
      }
      isStoppingRef.current = false;
    }
  }, []);

  // Runs local inspection immediately after decode (never auto-submits externally)
  const handleScanSuccess = useCallback(
    async (decodedText) => {
      if (handledScanRef.current) return;
      handledScanRef.current = true;

      playScanBeep();
      await safeStopScanner();

      if (!isMountedRef.current) return;
      setScanResult(decodedText);
      setVtAnalysis(null);
      setExternalProgress('');
      setUploadError('');
      setStatusText('');
      setActiveTab('overview');

      const localReport = detectInappropriateContent(decodedText, { isChildMode, vtReport: null });
      setAnalysisReport(localReport);

      if (onScanResult) {
        onScanResult(decodedText, 'qr', null);
      }
    },
    [safeStopScanner, playScanBeep, isChildMode, onScanResult]
  );

  // Explicit user-consented external VirusTotal check for public HTTP/HTTPS URLs only
  const handleExternalVirusTotalCheck = useCallback(async () => {
    if (!scanResult || !isSubmittableHttpUrl(scanResult) || isCheckingExternal) return;

    setIsCheckingExternal(true);
    setExternalProgress(isHindi ? 'VirusTotal को URL भेजा जा रहा है...' : 'Submitting URL to protected /api/virustotal...');

    try {
      const vtReport = await checkUrlWithVirusTotal(scanResult, {
        onProgress: (stage) => {
          if (!isMountedRef.current) return;
          if (stage === 'submitting') {
            setExternalProgress(isHindi ? 'VirusTotal को URL भेजा जा रहा है...' : 'Submitting URL to VirusTotal...');
          } else if (stage === 'polling') {
            setExternalProgress(isHindi ? 'विश्लेषण परिणाम की प्रतीक्षा...' : 'Waiting for VirusTotal analysis result...');
          }
        },
      });

      if (!isMountedRef.current) return;
      setVtAnalysis(vtReport);

      const updatedReport = detectInappropriateContent(scanResult, {
        isChildMode,
        vtReport,
      });
      setAnalysisReport(updatedReport);

      if (onScanResult && vtReport?.isRealApi) {
        onScanResult(scanResult, 'qr', vtReport);
      }
    } catch {
      if (!isMountedRef.current) return;
      const failedReport = {
        success: false,
        status: 'unavailable',
        isRealApi: false,
        payload: scanResult,
        verdict: 'unverified',
        error: 'Unexpected error while running external VirusTotal check.',
      };
      setVtAnalysis(failedReport);
      setAnalysisReport(detectInappropriateContent(scanResult, { isChildMode, vtReport: failedReport }));
    } finally {
      if (isMountedRef.current) {
        setIsCheckingExternal(false);
        setExternalProgress('');
      }
    }
  }, [scanResult, isCheckingExternal, isChildMode, isHindi, onScanResult]);

  // Refresh camera list ONLY after permission & startup succeeds (fixes blank mobile labels)
  const refreshCameraListAfterStart = useCallback(async (selectedId = null) => {
    try {
      const cameras = await Html5Qrcode.getCameras();
      if (!isMountedRef.current) return;
      const list = cameras || [];
      setAvailableCameras(list);
      if (selectedId && list.length > 0) {
        const idx = list.findIndex((cam) => cam.id === selectedId);
        if (idx >= 0) setActiveCameraIndex(idx);
      }
    } catch {
      // Camera enumeration unavailable on this browser
    }
  }, []);

  // Start Camera Scanning with clean lifecycle & proportional mobile qrbox
  const startCameraScan = useCallback(
    async (preferredCameraId = null) => {
      setCameraError('');
      setUploadError('');
      setStatusText('');

      if (!window.isSecureContext) {
        setCameraError(
          isHindi
            ? 'कैमरा एक्सेस के लिए HTTPS या localhost आवश्यक है।'
            : 'Camera access requires HTTPS or localhost.'
        );
        return;
      }

      try {
        await safeStopScanner();
        handledScanRef.current = false;
        setScanResult(null);
        setAnalysisReport(null);
        setVtAnalysis(null);
        setIsScanning(true);
        setStatusText(isHindi ? 'QR कैमरा स्कैनर सक्रिय...' : 'Optical QR scanner active — hold QR steady in frame...');

        const qrContainer = document.getElementById('qr-reader-viewport');
        if (!qrContainer) {
          throw new Error('Scanner viewport container not found.');
        }

        const html5QrCode = new Html5Qrcode('qr-reader-viewport', QR_READER_OPTIONS);
        html5QrCodeRef.current = html5QrCode;

        const scanConfig = {
          fps: 15,
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            const edgeSize = Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.72);
            return { width: edgeSize, height: edgeSize };
          },
          aspectRatio: 1.0,
        };

        if (preferredCameraId) {
          await html5QrCode.start(preferredCameraId, scanConfig, handleScanSuccess, () => {});
          await refreshCameraListAfterStart(preferredCameraId);
          return;
        }

        try {
          await html5QrCode.start({ facingMode: 'environment' }, scanConfig, handleScanSuccess, () => {});
          await refreshCameraListAfterStart();
          return;
        } catch (envErr) {
          if (envErr?.name === 'NotAllowedError') {
            throw envErr;
          }
          await html5QrCode.start({ facingMode: 'user' }, scanConfig, handleScanSuccess, () => {});
          await refreshCameraListAfterStart();
        }
      } catch (err) {
        const errorMessages = {
          NotAllowedError: isHindi
            ? 'कैमरा अनुमति अस्वीकृत। ब्राउज़र सेटिंग्स में कैमरा एक्सेस की अनुमति दें।'
            : 'Camera permission denied. Allow camera access in browser settings.',
          NotFoundError: isHindi
            ? 'इस डिवाइस पर कोई कैमरा नहीं मिला।'
            : 'No camera was found on this device.',
          NotReadableError: isHindi
            ? 'कैमरा किसी अन्य ऐप द्वारा उपयोग में है।'
            : 'Camera is currently in use by another application.',
        };
        setCameraError(
          errorMessages[err?.name] ||
            err?.message ||
            (isHindi ? 'कैमरा शुरू करने में असमर्थ। अपलोड मोड आज़माएं।' : 'Unable to start camera. Try Upload mode instead.')
        );
        await safeStopScanner();
      }
    },
    [handleScanSuccess, isHindi, refreshCameraListAfterStart, safeStopScanner]
  );

  const handleSwitchCamera = useCallback(async () => {
    if (availableCameras.length <= 1) return;
    const nextIndex = (activeCameraIndex + 1) % availableCameras.length;
    setActiveCameraIndex(nextIndex);
    const nextCamera = availableCameras[nextIndex];
    if (nextCamera) {
      await startCameraScan(nextCamera.id);
    }
  }, [availableCameras, activeCameraIndex, startCameraScan]);

  // Process uploaded or dropped image file with strict validation & downscaled fast scanFile(file, false)
  const processImageFile = useCallback(
    async (file) => {
      if (!file) return;

      setCameraError('');
      setUploadError('');

      if (!file.type.startsWith('image/')) {
        const msg = isHindi ? 'कृपया एक मान्य छवि फाइल चुनें।' : 'Please select a valid image.';
        setUploadError(msg);
        setStatusText(msg);
        return;
      }

      if (file.size > 10 * 1024 * 1024) {
        const msg = isHindi ? 'छवि 10 MB से छोटी होनी चाहिए।' : 'Image must be smaller than 10 MB.';
        setUploadError(msg);
        setStatusText(msg);
        return;
      }

      revokePreviewUrl();
      const previewUrl = URL.createObjectURL(file);
      previewObjectUrlRef.current = previewUrl;
      setUploadedPreview(previewUrl);

      let fileScanner = null;
      try {
        await safeStopScanner();
        handledScanRef.current = false;
        setScanResult(null);
        setAnalysisReport(null);
        setVtAnalysis(null);
        setIsScanning(true);
        setStatusText(isHindi ? 'छवि में QR कोड खोजा जा रहा है...' : 'Scanning uploaded image for QR code...');

        let hiddenEl = document.getElementById('qr-file-reader-hidden');
        if (!hiddenEl) {
          hiddenEl = document.createElement('div');
          hiddenEl.id = 'qr-file-reader-hidden';
          hiddenEl.style.display = 'none';
          document.body.appendChild(hiddenEl);
        }

        fileScanner = new Html5Qrcode('qr-file-reader-hidden', QR_READER_OPTIONS);
        html5QrCodeRef.current = fileScanner;

        const fastFile = await downscaleImageForFastQr(file);
        let decodedText;
        try {
          decodedText = await fileScanner.scanFile(fastFile, false);
        } catch (scaledErr) {
          if (fastFile !== file) {
            decodedText = await fileScanner.scanFile(file, false);
          } else {
            throw scaledErr;
          }
        }
        await handleScanSuccess(decodedText);
      } catch {
        setIsScanning(false);
        html5QrCodeRef.current = null;
        if (fileScanner) {
          try {
            fileScanner.clear();
          } catch {
            // Ignore clear notice
          }
        }
        const noQrMsg = isHindi
          ? 'इस छवि में कोई QR कोड नहीं मिला। कृपया स्पष्ट QR छवि अपलोड करें।'
          : 'No QR code detected in this image. Please upload a clear, high-contrast QR image.';
        setUploadError(noQrMsg);
        setStatusText(noQrMsg);
      } finally {
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    },
    [handleScanSuccess, isHindi, revokePreviewUrl, safeStopScanner]
  );

  const handleFileUpload = (event) => {
    const file = event.target.files?.[0];
    if (file) {
      processImageFile(file);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processImageFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleCopyPayload = () => {
    if (!scanResult) return;
    navigator.clipboard.writeText(scanResult).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleReset = useCallback(() => {
    handledScanRef.current = false;
    revokePreviewUrl();
    setScanResult(null);
    setAnalysisReport(null);
    setVtAnalysis(null);
    setStatusText('');
    setUploadError('');
    setCameraError('');
    setUploadedPreview(null);
    setExternalProgress('');
    setIsCheckingExternal(false);
    setActiveTab('overview');
  }, [revokePreviewUrl]);

  const handleSamplePreset = useCallback(
    (payload) => {
      handledScanRef.current = false;
      handleScanSuccess(payload);
    },
    [handleScanSuccess]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      revokePreviewUrl();
      safeStopScanner();
    };
  }, [revokePreviewUrl, safeStopScanner]);

  // Resolve visual styling strictly from the three truthful states
  const statusKey = analysisReport?.status || 'unverified';
  const isSuspicious = statusKey === 'suspicious';
  const isNoKnownIndicators = statusKey === 'no_known_indicators';
  const tech = analysisReport?.technicalDetails;
  const related = analysisReport?.relatedContent;

  const statusStyles = isSuspicious
    ? {
        wrapper: 'bg-gradient-to-r from-rose-950/70 via-red-950/40 to-slate-950/90 border-rose-500/70 text-rose-200',
        iconBox: 'bg-rose-500/20 border-2 border-rose-500 text-rose-400',
        badge: 'bg-rose-500 text-slate-950',
        subBadge: 'bg-rose-950/80 text-rose-300 border-rose-500/40',
      }
    : isNoKnownIndicators
    ? {
        wrapper: 'bg-gradient-to-r from-emerald-950/70 via-teal-950/40 to-slate-950/90 border-emerald-500/70 text-emerald-200',
        iconBox: 'bg-emerald-500/20 border-2 border-emerald-500 text-emerald-400',
        badge: 'bg-emerald-500 text-slate-950',
        subBadge: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40',
      }
    : {
        wrapper: 'bg-gradient-to-r from-amber-950/50 via-slate-900/70 to-slate-950/90 border-amber-500/60 text-amber-100',
        iconBox: 'bg-amber-500/20 border-2 border-amber-500 text-amber-400',
        badge: 'bg-amber-400 text-slate-950',
        subBadge: 'bg-amber-950/80 text-amber-300 border-amber-500/40',
      };

  return (
    <div className="flex flex-col gap-3.5 h-full cyber-card bg-[#0a0f1d] rounded-xl border border-[#1e2d4a] p-3.5 sm:p-4 font-mono text-xs text-[var(--text-primary)] relative overflow-hidden">
      {/* Header & Mode Switcher */}
      <div className="relative z-10 flex flex-wrap justify-between items-center gap-2 border-b border-[#1b2742] pb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)]">
            <QrCode size={18} />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              {isHindi ? 'QR कोड व सामग्री सुरक्षा स्कैनर' : 'QR Code & Payload Security Scanner'}
            </h3>
            <p className="text-[10px] text-[var(--text-muted)]">
              {isHindi
                ? 'स्थानीय नियम विश्लेषण + सहमति के बाद VirusTotal बाहरी जांच'
                : 'Local heuristic checks + optional consented external VirusTotal lookup'}
            </p>
          </div>
        </div>

        {/* Mode Toggle, Stop & Camera Switch */}
        <div className="flex items-center gap-1.5">
          {scanMode === 'camera' && isScanning && (
            <>
              {availableCameras.length > 1 && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  className="flex items-center gap-1 px-2 py-1 bg-[#131b2e] hover:bg-[#1c2844] text-[var(--accent)] border border-[#27395c] rounded-lg transition-colors cursor-pointer text-[11px] font-bold"
                  title={isHindi ? 'कैमरा बदलें' : 'Switch Camera'}
                >
                  <SwitchCamera size={14} />
                  <span>{isHindi ? 'बदलें' : 'Switch'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={safeStopScanner}
                className="flex items-center gap-1 px-2 py-1 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40 rounded-lg transition-colors cursor-pointer text-[11px] font-bold"
                title={isHindi ? 'कैमरा बंद करें' : 'Stop Camera'}
              >
                <VideoOff size={13} />
                <span>{isHindi ? 'बंद करें' : 'Stop'}</span>
              </button>
            </>
          )}

          <div className="flex bg-[#070b14] rounded-lg p-0.5 border border-[#1e2d4a]">
            <button
              type="button"
              onClick={() => {
                safeStopScanner();
                setUploadError('');
                setStatusText('');
                setScanMode('camera');
              }}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                scanMode === 'camera'
                  ? 'bg-[var(--accent)] text-slate-950 shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Camera size={12} />
              <span>{isHindi ? 'कैमरा' : 'Camera'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                safeStopScanner();
                setCameraError('');
                setStatusText('');
                setScanMode('upload');
              }}
              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                scanMode === 'upload'
                  ? 'bg-[var(--accent)] text-slate-950 shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Upload size={12} />
              <span>{isHindi ? 'अपलोड' : 'Upload'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="relative z-10 flex-grow flex flex-col gap-3">
        {scanResult && analysisReport ? (
          <div className="flex flex-col gap-3">
            {/* 1. THREE-STATE TRUSTWORTHY VERDICT BANNER */}
            <div className={`p-3.5 sm:p-4 rounded-xl border flex flex-col gap-2.5 shadow-xl ${statusStyles.wrapper}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${statusStyles.iconBox}`}>
                    {isSuspicious ? (
                      <ShieldAlert size={24} />
                    ) : isNoKnownIndicators ? (
                      <CheckCircle2 size={24} />
                    ) : (
                      <HelpCircle size={24} />
                    )}
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className={`px-2.5 py-0.5 rounded text-xs font-extrabold uppercase tracking-wider ${statusStyles.badge}`}>
                        {analysisReport.statusLabel}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${statusStyles.subBadge}`}>
                        {analysisReport.statusSubtitle}
                      </span>
                      {analysisReport.isChildSafetyViolation && (
                        <span className="text-[9.5px] font-bold text-amber-300 bg-amber-950/60 px-2 py-0.5 rounded border border-amber-500/40 flex items-center gap-1">
                          <Shield size={10} />
                          <span>Child Safety Flag</span>
                        </span>
                      )}
                    </div>

                    <h4 className="text-sm sm:text-base font-bold text-white">{analysisReport.title}</h4>
                  </div>
                </div>

                {/* External Check Status Pill */}
                <div className="bg-black/60 px-3 py-1.5 rounded-lg border border-white/10 text-right shrink-0">
                  <div className="text-[9px] uppercase tracking-wider text-[var(--text-muted)]">External Threat Check</div>
                  <div
                    className={`text-xs font-bold font-mono ${
                      vtAnalysis?.isRealApi && vtAnalysis?.flaggedCount > 0
                        ? 'text-rose-400'
                        : vtAnalysis?.isRealApi
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }`}
                  >
                    {vtAnalysis?.isRealApi
                      ? `${vtAnalysis.flaggedCount} / ${vtAnalysis.totalEngines} Flagged`
                      : vtAnalysis?.status === 'unavailable'
                      ? 'Unavailable'
                      : 'Not checked'}
                  </div>
                </div>
              </div>

              <div className="bg-black/50 border border-white/10 rounded-lg p-2.5 text-xs text-slate-200 leading-relaxed">
                <p className="font-semibold text-white mb-0.5">{analysisReport.statusExplanation}</p>
                <p className="text-slate-300">{analysisReport.reason}</p>
              </div>
            </div>

            {/* OPTIONAL USER-CONSENTED EXTERNAL VIRUSTOTAL CHECK */}
            {analysisReport.canSubmitExternally ? (
              <div className="p-3 rounded-xl bg-[#070b14] border border-[#1e2d4a] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                    <Globe size={14} />
                    <span>{isHindi ? 'बाहरी VirusTotal जांच (वैकल्पिक)' : 'External VirusTotal Verification (Optional)'}</span>
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)] leading-snug">
                    Privacy notice: VirusTotal warns that submitted URLs may be added to its public dataset. Nothing is sent unless you choose to submit.
                  </p>
                  {vtAnalysis?.status === 'unavailable' && vtAnalysis?.error && (
                    <p className="text-[10.5px] text-amber-300 font-semibold pt-0.5">
                      Status: {vtAnalysis.error}
                    </p>
                  )}
                  {isCheckingExternal && externalProgress && (
                    <p className="text-[10.5px] text-cyan-400 font-semibold pt-0.5 flex items-center gap-1.5">
                      <Loader2 size={12} className="animate-spin" />
                      <span>{externalProgress}</span>
                    </p>
                  )}
                </div>

                {!vtAnalysis?.isRealApi && (
                  <button
                    type="button"
                    onClick={handleExternalVirusTotalCheck}
                    disabled={isCheckingExternal}
                    className="px-3.5 py-2 bg-[var(--accent)] hover:bg-cyan-400 text-slate-950 font-bold rounded-lg text-[11px] flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {isCheckingExternal ? <Loader2 size={13} className="animate-spin" /> : <Globe size={13} />}
                    <span>{isCheckingExternal ? 'Checking...' : 'Submit URL to VirusTotal'}</span>
                  </button>
                )}

                {vtAnalysis?.isRealApi && vtAnalysis?.permalink && (
                  <a
                    href={vtAnalysis.permalink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 rounded-lg text-[11px] font-bold flex items-center gap-1 shrink-0"
                  >
                    <span>View VT Report</span>
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bg-[#070b14] border border-[#1e2d4a] flex items-center gap-2 text-[10.5px] text-[var(--text-muted)]">
                <Lock size={13} className="text-emerald-400 shrink-0" />
                <span>
                  Privacy protection: Private payment (UPI), contact, Wi-Fi, text, or local addresses are analyzed locally only and never submitted externally.
                </span>
              </div>
            )}

            {/* 2. INSPECTION TABS */}
            <div className="flex gap-1 bg-[#060a14] p-1 rounded-xl border border-[#1b2742] text-[11px] overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'overview'
                    ? 'bg-[var(--accent)] text-slate-950 shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-white'
                }`}
              >
                <FileText size={13} />
                <span>1. Payload & Overview</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('perimeter')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'perimeter'
                    ? 'bg-[var(--accent)] text-slate-950 shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-white'
                }`}
              >
                <Server size={13} />
                <span>2. Technical Parameters</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('related')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'related'
                    ? 'bg-[var(--accent)] text-slate-950 shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-white'
                }`}
              >
                <Info size={13} />
                <span>3. Related Guidance</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('threats')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === 'threats'
                    ? 'bg-[var(--accent)] text-slate-950 shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-white'
                }`}
              >
                <AlertTriangle size={13} />
                <span>4. Indicators ({analysisReport.indicators.length})</span>
              </button>
            </div>

            {/* TAB 1: PAYLOAD & OVERVIEW */}
            {activeTab === 'overview' && (
              <div className="bg-[#0b101e] border border-[#1e2d4a] rounded-xl p-3 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-[#18233a] pb-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent)]">
                    {analysisReport.parsedType === 'upi' ? (
                      <CreditCard size={15} />
                    ) : analysisReport.parsedType === 'wifi' ? (
                      <Wifi size={15} />
                    ) : analysisReport.parsedType === 'url' ? (
                      <Link2 size={15} />
                    ) : (
                      <FileText size={15} />
                    )}
                    <span className="uppercase">
                      {analysisReport.parsedType === 'upi'
                        ? 'UPI Payment URI'
                        : analysisReport.parsedType === 'url'
                        ? 'Web URL Target'
                        : analysisReport.parsedType === 'wifi'
                        ? 'Wi-Fi Configuration'
                        : `Decoded ${analysisReport.parsedType.toUpperCase()} Payload`}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyPayload}
                    className="flex items-center gap-1 px-2.5 py-1 bg-[#141d33] hover:bg-[#1e2c4d] text-white rounded-lg border border-[#27395c] text-[11px] transition-colors cursor-pointer"
                  >
                    {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    <span>{copied ? 'Copied!' : 'Copy Payload'}</span>
                  </button>
                </div>

                {/* Parsed UPI Details */}
                {tech?.upiFields && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] bg-[#070b14] p-3 rounded-lg border border-[#1b2742]">
                    <div>
                      <span className="text-[var(--text-muted)] block text-[10px] uppercase">Payee VPA</span>
                      <span className="font-bold text-amber-300 font-mono break-all">{tech.upiFields.payeeVpa}</span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block text-[10px] uppercase">Payee Name</span>
                      <span className="font-bold text-white">{tech.upiFields.payeeName}</span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block text-[10px] uppercase">Requested Amount</span>
                      <span className="font-bold text-rose-300 font-mono">{tech.upiFields.requestedAmount}</span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block text-[10px] uppercase">Note</span>
                      <span className="text-cyan-300 break-words">{tech.upiFields.transactionNote}</span>
                    </div>
                  </div>
                )}

                {/* Parsed Wi-Fi Details */}
                {tech?.wifiFields && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] bg-[#070b14] p-3 rounded-lg border border-[#1b2742]">
                    <div>
                      <span className="text-[var(--text-muted)] block text-[10px] uppercase">Network SSID</span>
                      <span className="font-bold text-white break-all">{tech.wifiFields.ssid}</span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block text-[10px] uppercase">Security Type</span>
                      <span className="font-bold text-cyan-300">{tech.wifiFields.encryption}</span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block text-[10px] uppercase">Hidden SSID</span>
                      <span className="text-slate-300">{tech.wifiFields.isHidden ? 'Yes' : 'No'}</span>
                    </div>
                  </div>
                )}

                {/* Raw Payload */}
                <div>
                  <div className="text-[10px] uppercase text-[var(--text-muted)] mb-1">Raw Decoded String</div>
                  <pre className="text-[11px] font-mono text-slate-300 break-all bg-[#070b14] p-3 rounded-lg border border-[#1b2742] max-h-28 overflow-y-auto whitespace-pre-wrap">
                    {scanResult}
                  </pre>
                </div>

                {/* Safety Advice */}
                <div className="p-2.5 rounded-lg bg-[#0e172a] border border-[#1e2d4a] text-[11px] space-y-1">
                  <div className="font-bold text-amber-400 flex items-center gap-1.5">
                    <Shield size={13} />
                    <span>Recommended Actions:</span>
                  </div>
                  {analysisReport.safetyAdvice.map((adv, idx) => (
                    <p key={idx} className="text-slate-300 text-[10.5px]">
                      → {adv}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 2: TECHNICAL PARAMETERS (ONLY PARSED VALUES OR 'Not checked') */}
            {activeTab === 'perimeter' && tech && (
              <div className="bg-[#0b101e] border border-[#1e2d4a] rounded-xl p-3 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-[#18233a] pb-2 text-xs font-bold text-[var(--accent)]">
                  <span>Parsed Payload & Inspection Status</span>
                  <span className="text-[10px] text-[var(--text-muted)] font-normal uppercase">
                    Type: {tech.payloadType}
                  </span>
                </div>

                {/* URL Parsed Fields */}
                {tech.parsedUrl && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2.5 bg-[#070b14] rounded-lg border border-[#1b2742]">
                      <span className="text-[var(--text-muted)] text-[10px] uppercase block">Parsed Hostname</span>
                      <span className="font-bold text-cyan-300 break-all">{tech.parsedUrl.hostname || 'None'}</span>
                    </div>
                    <div className="p-2.5 bg-[#070b14] rounded-lg border border-[#1b2742]">
                      <span className="text-[var(--text-muted)] text-[10px] uppercase block">URL Scheme & Path</span>
                      <span className="font-bold text-white break-all">
                        {tech.parsedUrl.scheme} {tech.parsedUrl.pathname || '/'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Honest Infrastructure & Lookup Status Table */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2.5 bg-[#070b14] rounded-lg border border-[#1b2742]">
                    <span className="text-[var(--text-muted)] text-[10px] uppercase block">Server IP & Location</span>
                    <span className="text-slate-400 font-mono">{tech.externalChecks.serverIp}</span>
                  </div>
                  <div className="p-2.5 bg-[#070b14] rounded-lg border border-[#1b2742]">
                    <span className="text-[var(--text-muted)] text-[10px] uppercase block">Hosting / ASN</span>
                    <span className="text-slate-400 font-mono">{tech.externalChecks.hostingProvider}</span>
                  </div>
                  <div className="p-2.5 bg-[#070b14] rounded-lg border border-[#1b2742]">
                    <span className="text-[var(--text-muted)] text-[10px] uppercase block">SSL / TLS Certificate</span>
                    <span className="text-slate-300 font-mono">{tech.externalChecks.sslCertificate}</span>
                  </div>
                  <div className="p-2.5 bg-[#070b14] rounded-lg border border-[#1b2742]">
                    <span className="text-[var(--text-muted)] text-[10px] uppercase block">Domain Age & Registrar</span>
                    <span className="text-slate-400 font-mono">{tech.externalChecks.domainAge}</span>
                  </div>
                  <div className="p-2.5 bg-[#070b14] rounded-lg border border-[#1b2742]">
                    <span className="text-[var(--text-muted)] text-[10px] uppercase block">Redirect Chain</span>
                    <span className="text-slate-400 font-mono">{tech.externalChecks.redirectChain}</span>
                  </div>
                  <div className="p-2.5 bg-[#070b14] rounded-lg border border-[#1b2742]">
                    <span className="text-[var(--text-muted)] text-[10px] uppercase block">External VirusTotal Check</span>
                    <span
                      className={`font-mono ${
                        vtAnalysis?.isRealApi ? 'text-cyan-300 font-bold' : 'text-amber-300'
                      }`}
                    >
                      {tech.externalChecks.externalReputation}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: RELATED GUIDANCE & PATTERN COMPARISON */}
            {activeTab === 'related' && related && (
              <div className="bg-[#0b101e] border border-[#1e2d4a] rounded-xl p-3 flex flex-col gap-3">
                <div className="border-b border-[#18233a] pb-2 text-xs font-bold text-[var(--accent)]">
                  Rule Context & Safe Reference Comparison
                </div>

                {related.comparison?.isSpoofed && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/50 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-rose-400 flex items-center gap-1.5">
                          <AlertOctagon size={14} />
                          <span>Scanned Target</span>
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">SUSPICIOUS</span>
                      </div>
                      <div className="p-2 rounded bg-black/50 border border-rose-500/30 text-[11px] text-rose-300 break-all">
                        {related.comparison.scannedTarget}
                      </div>
                      <p className="text-[10.5px] text-rose-200/80">{related.comparison.note}</p>
                    </div>

                    {related.comparison.officialReference && (
                      <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/50 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-emerald-400 flex items-center gap-1.5">
                            <CheckCircle2 size={14} />
                            <span>Known Brand Domain</span>
                          </span>
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">REFERENCE</span>
                        </div>
                        <div className="p-2 rounded bg-black/50 border border-emerald-500/30 text-[11px] text-emerald-300 break-all flex items-center justify-between gap-1">
                          <span className="truncate">{related.comparison.officialReference}</span>
                          <a
                            href={related.comparison.officialReference}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1 rounded hover:bg-emerald-500/20 text-emerald-400 shrink-0"
                            title="Open Reference Domain"
                          >
                            <ExternalLink size={13} />
                          </a>
                        </div>
                        <p className="text-[10.5px] text-emerald-200/80">
                          Official website in local reference list for {related.comparison.impersonatedBrand}.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                <div className="p-3 rounded-xl bg-[#070b14] border border-[#1b2742] space-y-1.5">
                  <div className="text-[10.5px] font-bold text-amber-400 uppercase tracking-wide flex items-center gap-1.5">
                    <Info size={13} />
                    <span>Rule & Risk Explanation</span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">{related.patternSummary.summary}</p>
                  <div className="p-2 rounded bg-[#0b101e] border border-[#1e2d4a] text-[10.5px] text-slate-300">
                    <span className="font-bold text-white mr-1">What this means:</span>
                    {related.patternSummary.impact}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: INDICATORS & EXTERNAL VIRUSTOTAL RESULTS */}
            {activeTab === 'threats' && (
              <div className="bg-[#0b101e] border border-[#1e2d4a] rounded-xl p-3 flex flex-col gap-2.5">
                <div className="border-b border-[#18233a] pb-2 text-xs font-bold text-[var(--text-primary)] flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle size={14} className={isSuspicious ? 'text-rose-400' : 'text-amber-400'} />
                    <span>Detected Rules & Indicators</span>
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    {analysisReport.indicators.length} recorded
                  </span>
                </div>

                <div className="space-y-1.5 overflow-y-auto max-h-44 pr-1">
                  {analysisReport.indicators.map((ind, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2 text-[11px] leading-snug p-2 rounded bg-[#070b14] border border-[#1b2742]"
                    >
                      <span className={`${isSuspicious ? 'text-rose-400' : 'text-cyan-400'} shrink-0 mt-0.5`}>•</span>
                      <span className="text-slate-300">{ind}</span>
                    </div>
                  ))}
                  {analysisReport.indicators.length === 0 && (
                    <div className="text-[11px] text-amber-300 p-3 text-center bg-amber-950/20 rounded border border-amber-500/20">
                      No local suspicious patterns matched. External verification is {tech?.externalChecks?.externalReputation || 'Not checked'}.
                    </div>
                  )}
                </div>

                {vtAnalysis?.isRealApi && Array.isArray(vtAnalysis.vendors) && vtAnalysis.vendors.length > 0 && (
                  <div className="pt-2 border-t border-[#18233a] space-y-1.5">
                    <div className="text-[10.5px] font-bold text-cyan-300">
                      Real VirusTotal Vendor Breakdown ({vtAnalysis.vendors.length} engines returned)
                    </div>
                    <div className="max-h-36 overflow-y-auto rounded-lg border border-[#1b2742] bg-[#070b14] divide-y divide-[#1b2742]">
                      {vtAnalysis.vendors.slice(0, 40).map((vendor, vIdx) => {
                        const flagged = vendor.category === 'malicious' || vendor.category === 'suspicious';
                        return (
                          <div key={vIdx} className="flex items-center justify-between px-2.5 py-1.5 text-[10.5px]">
                            <span className="text-white font-semibold">{vendor.name}</span>
                            <span className={flagged ? 'text-rose-400 font-bold' : 'text-slate-400'}>
                              {vendor.category} ({vendor.result})
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Bottom Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#18233a]">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="tel:1930"
                  className="px-3.5 py-1.5 bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/40 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <PhoneCall size={12} />
                  <span>1930 Cyber Helpline</span>
                </a>

                {related?.comparison?.officialReference && (
                  <a
                    href={related.comparison.officialReference}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/40 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
                  >
                    <span>Open Official Reference</span>
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>

              <button
                type="button"
                onClick={handleReset}
                className="px-4 py-1.5 bg-[var(--accent)] text-slate-950 hover:bg-cyan-400 font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <RefreshCw size={12} />
                <span>{isHindi ? 'दूसरा QR स्कैन करें' : 'Scan Another QR'}</span>
              </button>
            </div>
          </div>
        ) : (
          /* ACTIVE CAMERA OR UPLOAD VIEW */
          <>
            {scanMode === 'camera' ? (
              <div className="relative w-full aspect-square max-h-[280px] bg-[#070b14] rounded-xl border border-[#1e2d4a] overflow-hidden mx-auto shadow-inner flex items-center justify-center">
                <div id="qr-reader-viewport" className="w-full h-full object-cover" />

                {!isScanning && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#070b14]/92 backdrop-blur-sm z-10 p-4 text-center">
                    <button
                      type="button"
                      onClick={() => startCameraScan()}
                      className="px-5 py-2.5 bg-[var(--accent)] text-slate-950 font-bold rounded-xl hover:bg-cyan-400 transition-all flex items-center gap-2 text-xs cursor-pointer"
                    >
                      <Camera size={16} />
                      <span>{isHindi ? 'कैमरा स्कैनर शुरू करें' : 'Start Camera QR Scanner'}</span>
                    </button>
                    <p className="text-[10px] text-[var(--text-muted)] mt-2 max-w-xs">
                      {isHindi
                        ? 'QR कोड स्कैन होने के बाद स्थानीय जांच तुरंत दिखेगी।'
                        : 'Reads QR codes via camera and checks local threat rules first before any optional external lookup.'}
                    </p>
                    {cameraError && (
                      <div
                        role="alert"
                        className="text-[11px] text-rose-300 font-bold mt-2.5 bg-rose-500/15 p-2 rounded-lg border border-rose-500/40 max-w-sm"
                      >
                        {cameraError}
                      </div>
                    )}
                  </div>
                )}

                {isScanning && (
                  <div className="absolute inset-0 pointer-events-none z-10 flex items-center justify-center">
                    <div className="w-48 h-48 border-2 border-dashed border-[var(--accent)]/70 rounded-2xl relative">
                      <div className="absolute -top-1 -left-1 w-4 h-4 border-t-2 border-l-2 border-[var(--accent)]" />
                      <div className="absolute -top-1 -right-1 w-4 h-4 border-t-2 border-r-2 border-[var(--accent)]" />
                      <div className="absolute -bottom-1 -left-1 w-4 h-4 border-b-2 border-l-2 border-[var(--accent)]" />
                      <div className="absolute -bottom-1 -right-1 w-4 h-4 border-b-2 border-r-2 border-[var(--accent)]" />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div
                className="relative w-full aspect-square max-h-[280px] flex flex-col items-center justify-center bg-[#070b14] rounded-xl border-2 border-dashed border-[#1e2d4a] hover:border-[var(--accent)] transition-colors p-4 mx-auto cursor-pointer group"
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploadedPreview ? (
                  <div className="flex flex-col items-center gap-2">
                    <img
                      src={uploadedPreview}
                      alt="Uploaded QR preview"
                      className="max-h-36 rounded-lg object-contain border border-[#27395c]"
                    />
                    <span className="text-[10.5px] text-[var(--accent)] underline">
                      {isHindi ? 'दूसरी छवि चुनें' : 'Click to upload another image'}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="w-12 h-12 rounded-full bg-[var(--accent)]/10 border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)] mb-2 group-hover:scale-110 transition-transform">
                      <Upload size={22} />
                    </div>
                    <p className="text-xs font-bold text-[var(--text-primary)] mb-1">
                      {isHindi ? 'QR छवि यहाँ ड्रैग करें' : 'Drop QR Code Image Here'}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)] mb-3">
                      {isHindi ? 'या फाइल चुनें (PNG, JPG, WEBP · <10 MB)' : 'or click to browse image (< 10 MB)'}
                    </p>
                    <div className="px-3.5 py-1.5 bg-[#131b2e] text-[var(--text-primary)] border border-[#27395c] rounded-lg text-xs font-bold shadow-sm">
                      {isHindi ? 'छवि चुनें' : 'Choose Image File'}
                    </div>
                  </>
                )}

                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                />
              </div>
            )}

            {/* Live Status OR Clear Upload Error */}
            {isScanning && statusText && (
              <div className="text-center text-xs font-mono font-bold text-[var(--accent)] flex items-center justify-center gap-2 py-1">
                <Activity size={14} className="animate-spin text-emerald-400" />
                <span>{statusText}</span>
              </div>
            )}

            {!isScanning && (uploadError || statusText) && (
              <div
                role="status"
                className="text-center text-xs font-mono font-bold text-rose-300 bg-rose-500/10 border border-rose-500/40 rounded-lg px-3 py-2 flex items-center justify-center gap-2"
              >
                <AlertTriangle size={14} className="shrink-0" />
                <span>{uploadError || statusText}</span>
              </div>
            )}

            {/* Quick Test Presets */}
            <div className="mt-1 pt-3 border-t border-[#18233a] flex flex-col gap-2">
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="font-bold text-[var(--text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles size={12} className="text-amber-400" />
                  <span>{isHindi ? 'त्वरित परीक्षण नमूने:' : 'Sample Test Payloads (Local Rules & Unverified Test):'}</span>
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {SAMPLE_QR_TESTS.map((test) => (
                  <button
                    key={test.id}
                    type="button"
                    onClick={() => handleSamplePreset(test.payload)}
                    className="p-1.5 sm:p-2 rounded-lg bg-[#070b14] hover:bg-[#131b2e] border border-[#1b2742] hover:border-[var(--accent)] text-left transition-all cursor-pointer group flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-base shrink-0">{test.icon}</span>
                      <span
                        className={`text-[8.5px] font-extrabold uppercase px-1 rounded ${
                          test.tone === 'suspicious'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {test.badge}
                      </span>
                    </div>
                    <div className="text-[10px] font-bold text-[var(--text-primary)] group-hover:text-[var(--accent)] truncate">
                      {test.label}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default React.memo(QRScanner);
