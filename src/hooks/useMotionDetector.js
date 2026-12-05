import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Pure Motion Measurement Hook
 * Measures pixel frame-difference and device accelerometer/orientation changes.
 * Strictly reports motion levels only — does not emit security or authenticity verdicts.
 */
export default function useMotionDetector(videoRef, isCameraActive) {
  const [motionData, setMotionData] = useState({
    motionScore: 0,
    motionStatus: 'IDLE',
    alpha: 0,
    beta: 0,
    gamma: 0,
    posX: 50,
    posY: 50,
    sensorActive: false,
  });

  const canvasRef = useRef(null);
  const prevFrameRef = useRef(null);
  const animFrameRef = useRef(null);
  const lastSensorTimeRef = useRef(0);
  const lastFrameTimeRef = useRef(0);

  // 1. Device Sensor Motion Listener (Only active when camera is live, throttled to ~8fps)
  useEffect(() => {
    if (!isCameraActive) {
      prevFrameRef.current = null;
      setMotionData((prev) => ({
        ...prev,
        motionScore: 0,
        motionStatus: 'IDLE',
        sensorActive: false,
      }));
      return;
    }

    const handleDeviceMotion = (e) => {
      const now = performance.now();
      if (now - lastSensorTimeRef.current < 120) return;
      lastSensorTimeRef.current = now;

      const acc = e.accelerationIncludingGravity || e.acceleration;
      if (!acc) return;

      const totalAcc = Math.sqrt((acc.x || 0) ** 2 + (acc.y || 0) ** 2 + (acc.z || 0) ** 2);
      const deltaAcc = Math.abs(totalAcc - 9.81);

      setMotionData((prev) => {
        const newScore = Math.min(100, Math.round(deltaAcc * 15));
        const status = newScore > 50 ? 'HIGH_MOTION' : newScore > 20 ? 'MODERATE_MOTION' : 'STABLE';
        const posX = Math.max(10, Math.min(90, prev.posX + (acc.x || 0) * 1.5));
        const posY = Math.max(10, Math.min(90, prev.posY - (acc.y || 0) * 1.5));

        return {
          ...prev,
          motionScore: newScore,
          motionStatus: status,
          posX,
          posY,
          sensorActive: true,
        };
      });
    };

    const handleDeviceOrientation = (e) => {
      const now = performance.now();
      if (now - lastSensorTimeRef.current < 150) return;

      setMotionData((prev) => ({
        ...prev,
        alpha: Math.round(e.alpha || 0),
        beta: Math.round(e.beta || 0),
        gamma: Math.round(e.gamma || 0),
      }));
    };

    if (window.DeviceMotionEvent) {
      window.addEventListener('devicemotion', handleDeviceMotion, { passive: true });
    }
    if (window.DeviceOrientationEvent) {
      window.addEventListener('deviceorientation', handleDeviceOrientation, { passive: true });
    }

    return () => {
      if (window.DeviceMotionEvent) {
        window.removeEventListener('devicemotion', handleDeviceMotion);
      }
      if (window.DeviceOrientationEvent) {
        window.removeEventListener('deviceorientation', handleDeviceOrientation);
      }
    };
  }, [isCameraActive]);

  // 2. Video Frame Difference Motion Measurement (Throttled to ~5fps)
  const analyzeFrameMotion = useCallback(() => {
    if (!videoRef?.current || !isCameraActive) return;

    const video = videoRef.current;
    if (video.readyState < 2) {
      animFrameRef.current = requestAnimationFrame(analyzeFrameMotion);
      return;
    }

    const now = performance.now();
    if (now - lastFrameTimeRef.current < 200) {
      animFrameRef.current = requestAnimationFrame(analyzeFrameMotion);
      return;
    }
    lastFrameTimeRef.current = now;

    if (!canvasRef.current) {
      canvasRef.current = document.createElement('canvas');
      canvasRef.current.width = 120;
      canvasRef.current.height = 90;
    }

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(video, 0, 0, 120, 90);
      try {
        const frameData = ctx.getImageData(0, 0, 120, 90).data;

        if (prevFrameRef.current) {
          let diff = 0;
          for (let i = 0; i < frameData.length; i += 32) {
            diff += Math.abs(frameData[i] - prevFrameRef.current[i]);
          }
          const pixelMotionScore = Math.min(100, Math.round(diff / 300));

          setMotionData((prev) => {
            const motionStatus =
              pixelMotionScore > 50 ? 'HIGH_MOTION' : pixelMotionScore > 20 ? 'MODERATE_MOTION' : 'STABLE';
            return {
              ...prev,
              motionScore: pixelMotionScore,
              motionStatus,
            };
          });
        }
        prevFrameRef.current = frameData;
      } catch {
        // Safe catch for transient canvas read errors
      }
    }

    animFrameRef.current = requestAnimationFrame(analyzeFrameMotion);
  }, [videoRef, isCameraActive]);

  useEffect(() => {
    if (isCameraActive) {
      animFrameRef.current = requestAnimationFrame(analyzeFrameMotion);
    } else if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [isCameraActive, analyzeFrameMotion]);

  return motionData;
}
