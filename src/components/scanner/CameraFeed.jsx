import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Camera, Video, VideoOff, SwitchCamera, AlertCircle } from 'lucide-react';

const CameraFeed = () => {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const startingRef = useRef(false);

  const [stream, setStream] = useState(null);
  const [isActive, setIsActive] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [error, setError] = useState('');

  // Attach the stream after React renders the video element
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;

    video.srcObject = stream;
    video.play().catch(() => {
      setError('Camera started, but video preview could not play. Please retry.');
    });

    return () => {
      if (video.srcObject === stream) {
        video.srcObject = null;
      }
    };
  }, [stream]);

  // Start camera
  const startCamera = useCallback(async (mode = facingMode) => {
    if (startingRef.current) return;
    startingRef.current = true;
    setIsStarting(true);
    setError('');

    try {
      if (!window.isSecureContext) {
        throw new Error('Camera access requires HTTPS or localhost.');
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not supported by this browser.');
      }

      // Release any previously active camera
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setStream(null);
      setIsActive(false);

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });

      streamRef.current = mediaStream;
      setStream(mediaStream);
      setFacingMode(mode);
      setIsActive(true);
    } catch (err) {
      const errors = {
        NotAllowedError: 'Camera permission denied. Allow camera access in browser settings.',
        NotFoundError: 'No camera was found on this device.',
        NotReadableError: 'Camera is being used by another application.',
        OverconstrainedError: 'Selected camera mode is not supported.',
      };
      setError(errors[err?.name] || err?.message || 'Unable to start camera.');
    } finally {
      startingRef.current = false;
      setIsStarting(false);
    }
  }, [facingMode]);

  // Stop camera and release hardware
  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
    setIsActive(false);
  }, []);

  // Switch between front and rear cameras
  const switchCamera = () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    startCamera(nextMode);
  };

  // Stop camera when component is removed
  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  return (
    <div className="flex flex-col gap-4 w-full font-mono">
      {/* Camera Preview */}
      <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-[#0B0F19] border border-[#27395C]">
        {/* Keep video mounted so the ref is always available */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${isActive ? 'block' : 'hidden'}`}
        />

        {!isActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center">
            <Camera size={42} className="text-[var(--accent)]" />
            <p className="text-sm font-bold text-white">
              Camera Preview Inactive
            </p>
            <p className="text-xs text-slate-400">
              Start your camera to view the live stream.
            </p>
            {error && (
              <div
                role="alert"
                className="text-xs text-rose-400 flex gap-2 items-center bg-rose-500/10 border border-rose-500/30 px-3 py-2 rounded-lg"
              >
                <AlertCircle size={16} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>
        )}

        {isActive && (
          <div className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-black/80 text-emerald-400 text-xs font-bold flex items-center gap-2 border border-emerald-500/30">
            <span>● LIVE CAMERA PREVIEW</span>
            <span className="text-[10px] text-slate-300 uppercase">
              [{facingMode === 'environment' ? 'REAR' : 'FRONT'}]
            </span>
          </div>
        )}
      </div>

      {/* Camera Controls */}
      <div className="flex flex-wrap justify-center gap-3">
        {isActive && (
          <button
            type="button"
            onClick={switchCamera}
            disabled={isStarting}
            className="flex items-center gap-2 px-4 py-2 rounded-lg border border-[#27395C] text-white text-xs hover:border-[var(--accent)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            <SwitchCamera size={16} />
            <span>Switch Camera</span>
          </button>
        )}

        <button
          type="button"
          onClick={isActive ? stopCamera : () => startCamera()}
          disabled={isStarting}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-[var(--accent)] text-slate-950 disabled:opacity-50 cursor-pointer hover:bg-cyan-400 transition-colors"
        >
          {isActive ? (
            <>
              <VideoOff size={16} />
              <span>Stop Camera</span>
            </>
          ) : (
            <>
              <Video size={16} />
              <span>{isStarting ? 'Starting Camera...' : 'Start Camera'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export default CameraFeed;
