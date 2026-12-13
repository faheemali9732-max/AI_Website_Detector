import React, { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Camera,
  StopCircle,
  Upload,
  X,
  SwitchCamera,
  Flashlight,
  ZoomIn,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  CheckCircle2,
  Aperture,
  ChevronDown,
  ChevronUp,
  Activity,
} from 'lucide-react';
import {
  ALL_FORMAT_LABELS,
  DECODER_LIBRARY_INFO,
  analyzeFrameQuality,
  createMultiFormatReader,
  decodeBarcodeOrQrFromImage,
  decodeCanvasFrame,
  getNativeBarcodeDetector,
  normalizeFormatName,
} from '../../utils/codeDecoder';

const RESOLUTION_PRESETS = [
  { key: '720p', label: 'HD 1280×720 (Recommended)', width: 1280, height: 720 },
  { key: '1080p', label: 'Full HD 1920×1080 (Fine Print)', width: 1920, height: 1080 },
  { key: '480p', label: 'Standard 640×480 (Fast)', width: 640, height: 480 },
];

async function captureCanvasAsFile(canvas) {
  if (!canvas || typeof canvas.toBlob !== 'function') return null;
  try {
    return await Promise.race([
      new Promise((resolve) => {
        canvas.toBlob(
          (blob) => {
            resolve(blob ? new File([blob], `live-frame-${Date.now()}.jpg`, { type: 'image/jpeg' }) : null);
          },
          'image/jpeg',
          0.9
        );
      }),
      new Promise((resolve) => setTimeout(() => resolve(null), 150)),
    ]);
  } catch {
    return null;
  }
}

function redactDiagnosticText(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'None';
  // Avoid leaking long private payloads, Wi-Fi passwords, or payment secrets in diagnostics
  const safe = s.replace(/P:[^;]+/gi, 'P:***').replace(/token=[^&\s]+/gi, 'token=***');
  return safe.length > 48 ? `${safe.slice(0, 28)}…${safe.slice(-8)}` : safe;
}

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1040, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.13);
    setTimeout(() => ctx.close().catch(() => {}), 200);
  } catch {
    // Ignore audio context restriction
  }
}

export default function BarcodeQrScannerModal({
  isOpen,
  onClose,
  onDetected,
  onCapturedPhoto,
  title = 'Live QR Code Scanner',
  scanMode = 'qr',
  continuousMode = false,
  onToggleContinuous,
  duplicateCooldownMs = 3500,
}) {
  const modalBoxRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);
  const decodeInFlightRef = useRef(false);
  const qualityTickRef = useRef(0);
  const lastDetectedRef = useRef({ text: '', ts: 0 });
  const pausedRef = useRef(false);
  const mountedRef = useRef(true);
  const diagCountersRef = useRef({ framesProcessed: 0, decoderAttempts: 0 });

  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [resolutionKey, setResolutionKey] = useState('720p');
  const [scanning, setScanning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stage, setStage] = useState('Camera ready');
  const [camError, setCamError] = useState('');
  const [guidanceMsg, setGuidanceMsg] = useState('');

  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [focusSupported, setFocusSupported] = useState(false);
  const [zoomCaps, setZoomCaps] = useState(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vibrateEnabled, setVibrateEnabled] = useState(true);

  const [detectedHighlight, setDetectedHighlight] = useState(null);
  const [lastDetectionInfo, setLastDetectionInfo] = useState(null);
  const [capturedPhoto, setCapturedPhoto] = useState(null);

  const [diagOpen, setDiagOpen] = useState(false);
  const [diag, setDiag] = useState({
    cameraStatus: 'disconnected',
    videoReady: 'Stopped',
    actualResolution: 'N/A',
    activeDecoder: `ZXing (${DECODER_LIBRARY_INFO.zxingLibraryVersion}) + jsQR (${DECODER_LIBRARY_INFO.jsqrVersion})`,
    nativeFormats: [],
    framesProcessed: 0,
    decoderAttempts: 0,
    lastDetection: 'None',
    lastDecoderError: 'None',
    automaticLookupStatus: 'idle',
    backendResponseStatus: 'idle',
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const stopAllMediaTracks = useCallback(() => {
    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    decodeInFlightRef.current = false;
    qualityTickRef.current = 0;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchSupported(false);
    setTorchOn(false);
    setFocusSupported(false);
    setZoomCaps(null);
    setScanning(false);
    setStage('Camera ready');
    setDiag((prev) => ({
      ...prev,
      cameraStatus: prev.cameraStatus === 'denied' ? 'denied' : 'disconnected',
      videoReady: 'Stopped',
    }));
  }, []);

  const clearCapturedPhoto = useCallback(() => {
    setCapturedPhoto((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const cams = all.filter((d) => d.kind === 'videoinput');
      setDevices(cams);
      if (cams.length) {
        const rear = cams.find((c) => /back|rear|environment/i.test(c.label));
        setSelectedDeviceId((prev) => prev || (rear ? rear.deviceId : cams[0].deviceId));
      }
    } catch {
      // ignore enumeration errors before permission
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopAllMediaTracks();
      clearCapturedPhoto();
      setLastDetectionInfo(null);
      setDetectedHighlight(null);
      setGuidanceMsg('');
      return undefined;
    }
    refreshDevices();
    getNativeBarcodeDetector(scanMode).then((nativeInfo) => {
      if (!mountedRef.current) return;
      setDiag((prev) => ({
        ...prev,
        activeDecoder: nativeInfo.available
          ? `Native BarcodeDetector + ZXing (${DECODER_LIBRARY_INFO.zxingLibraryVersion}) + jsQR (${DECODER_LIBRARY_INFO.jsqrVersion})`
          : `ZXing (@zxing/library ${DECODER_LIBRARY_INFO.zxingLibraryVersion}) + jsQR (${DECODER_LIBRARY_INFO.jsqrVersion}) [Fallback Active]`,
        nativeFormats: nativeInfo.formats || [],
      }));
    });

    const handleUnload = () => stopAllMediaTracks();
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      stopAllMediaTracks();
    };
  }, [isOpen, scanMode, refreshDevices, stopAllMediaTracks, clearCapturedPhoto]);

  const handleDetectionHit = useCallback(
    async (hit) => {
      if (!hit?.text || pausedRef.current) return;
      const now = Date.now();
      if (lastDetectedRef.current.text === hit.text && now - lastDetectedRef.current.ts < duplicateCooldownMs) {
        return;
      }
      lastDetectedRef.current = { text: hit.text, ts: now };

      const normalizedFmt = normalizeFormatName(hit.format);
      const engineLabel = hit.engine || 'multi_decoder';
      const atTime = new Date().toLocaleTimeString();

      if (soundEnabled) playScanBeep();
      if (vibrateEnabled && navigator.vibrate) navigator.vibrate(75);

      setDetectedHighlight(hit.bounds || { boxFlash: true });
      setLastDetectionInfo({ text: hit.text, format: normalizedFmt, engine: engineLabel, at: atTime });
      setStage('Code detected — Fetching item details...');
      setGuidanceMsg('');
      setDiag((prev) => ({
        ...prev,
        lastDetection: `${normalizedFmt} via ${engineLabel} (${redactDiagnosticText(hit.text)}) @ ${atTime}`,
        lastDecoderError: 'None',
        automaticLookupStatus: 'dispatched',
        backendResponseStatus: 'pending',
      }));

      toast.success(`Decoded (${normalizedFmt}): ${hit.text.slice(0, 42)}`);

      if (!continuousMode) {
        stopAllMediaTracks();
        onClose();
      } else {
        setTimeout(() => {
          if (mountedRef.current) setDetectedHighlight(null);
        }, 1200);
      }

      try {
        const resSummary = await Promise.resolve(
          onDetected?.({
            text: hit.text,
            format: normalizedFmt,
            bounds: hit.bounds || null,
            engine: engineLabel,
            capturedFile: hit.capturedFile || null,
          })
        );
        if (mountedRef.current) {
          setDiag((prev) => ({
            ...prev,
            automaticLookupStatus: resSummary?.ok === false ? 'error' : 'completed',
            backendResponseStatus: resSummary?.status || 'completed',
          }));
          if (continuousMode) {
            setStage('Ready for next code');
          }
        }
      } catch (err) {
        if (mountedRef.current) {
          setDiag((prev) => ({
            ...prev,
            automaticLookupStatus: 'error',
            backendResponseStatus: redactDiagnosticText(err?.message || 'Lookup failed'),
          }));
        }
      }
    },
    [continuousMode, duplicateCooldownMs, onClose, onDetected, soundEnabled, stopAllMediaTracks, vibrateEnabled]
  );

  const openMediaStreamWithFallback = async (targetId, preset) => {
    const baseTarget = targetId ? { deviceId: { ideal: targetId } } : { facingMode: { ideal: 'environment' } };
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { ...baseTarget, width: { ideal: preset.width }, height: { ideal: preset.height } },
        audio: false,
      });
    } catch (err) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError' || err?.name === 'NotFoundError') {
        throw err;
      }
      try {
        return await navigator.mediaDevices.getUserMedia({ video: baseTarget, audio: false });
      } catch (innerErr) {
        if (innerErr?.name === 'NotAllowedError' || innerErr?.name === 'PermissionDeniedError') {
          throw innerErr;
        }
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
    }
  };

  const startCamera = async (overrideDeviceId, overrideResKey) => {
    setCamError('');
    setGuidanceMsg('');
    setPaused(false);
    stopAllMediaTracks();
    diagCountersRef.current = { framesProcessed: 0, decoderAttempts: 0 };

    if (typeof window !== 'undefined' && !window.isSecureContext && !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
      setCamError('Camera access requires HTTPS or localhost.');
      setDiag((prev) => ({ ...prev, cameraStatus: 'error', lastDecoderError: 'Insecure context (not HTTPS/localhost)' }));
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError('Camera capture is not supported in this browser. Upload a QR or barcode image instead.');
      setDiag((prev) => ({ ...prev, cameraStatus: 'error', lastDecoderError: 'mediaDevices.getUserMedia unsupported' }));
      return;
    }

    const activePreset = RESOLUTION_PRESETS.find((r) => r.key === (overrideResKey || resolutionKey)) || RESOLUTION_PRESETS[0];
    const targetId = overrideDeviceId !== undefined ? overrideDeviceId : selectedDeviceId;

    setDiag((prev) => ({
      ...prev,
      cameraStatus: 'connecting',
      videoReady: 'Initializing stream...',
      actualResolution: `Requesting ${activePreset.width}×${activePreset.height}`,
      framesProcessed: 0,
      decoderAttempts: 0,
      lastDecoderError: 'None',
    }));

    try {
      const stream = await openMediaStreamWithFallback(targetId, activePreset);
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setScanning(true);
      setStage('Searching for code');

      await refreshDevices();

      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings?.() || {};
      if (settings.width && settings.height) {
        setDiag((prev) => ({ ...prev, actualResolution: `${settings.width}×${settings.height}` }));
      }
      if (track?.getCapabilities) {
        const caps = track.getCapabilities();
        setTorchSupported(Boolean(caps.torch));
        setFocusSupported(Array.isArray(caps.focusMode) && caps.focusMode.length > 0);
        if (caps.zoom && caps.zoom.max > caps.zoom.min) {
          setZoomCaps({ min: caps.zoom.min, max: caps.zoom.max, step: caps.zoom.step || 0.1 });
          setZoomLevel(settings.zoom || caps.zoom.min || 1);
        }
        if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
          track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await Promise.resolve(videoRef.current.play()).catch(() => {});
      }

      setDiag((prev) => ({ ...prev, cameraStatus: 'connected' }));

      // Single coordinated continuous video loop (no competing decodeFromStream instance!)
      const canvas = document.createElement('canvas');
      const zxingReader = createMultiFormatReader(scanMode);

      const runScanTick = async () => {
        if (!streamRef.current || !mountedRef.current) return;
        const v = videoRef.current;

        if (!pausedRef.current && !document.hidden && !decodeInFlightRef.current && v) {
          const ready = v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0;
          if (!ready) {
            setDiag((prev) => ({
              ...prev,
              videoReady: `Waiting for video frames (readyState ${v.readyState})`,
            }));
          } else {
            decodeInFlightRef.current = true;
            try {
              diagCountersRef.current.framesProcessed += 1;
              if (canvas.width !== v.videoWidth || canvas.height !== v.videoHeight) {
                canvas.width = v.videoWidth;
                canvas.height = v.videoHeight;
              }
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                diagCountersRef.current.decoderAttempts += 1;

                const includeRot = diagCountersRef.current.decoderAttempts % 2 === 0;
                const res = await decodeCanvasFrame(canvas, {
                  scanMode,
                  includeRotated: includeRot,
                  tryInverted: diagCountersRef.current.decoderAttempts % 3 === 0,
                  reader: zxingReader,
                });

                if (res.ok) {
                  const capturedFile = await captureCanvasAsFile(canvas);
                  await handleDetectionHit({ ...res, capturedFile });
                } else {
                  qualityTickRef.current += 1;
                  if (qualityTickRef.current % 6 === 0) {
                    const qual = analyzeFrameQuality(canvas);
                    if (qual.isDark) {
                      setGuidanceMsg('Low lighting detected — enable Flash or move closer to a bright light source.');
                    } else if (qual.isBlurry) {
                      setGuidanceMsg(
                        'Low edge sharpness detected — hold barcode ~25–35 cm from webcam (fixed-focus laptop cams blur very close objects) or try Full HD.'
                      );
                    } else {
                      setGuidanceMsg('');
                    }
                  }
                  if (diagCountersRef.current.framesProcessed % 4 === 0 || diagCountersRef.current.framesProcessed <= 2) {
                    setDiag((prev) => ({
                      ...prev,
                      videoReady: `Ready (${v.videoWidth}×${v.videoHeight})`,
                      actualResolution: `${v.videoWidth}×${v.videoHeight}`,
                      framesProcessed: diagCountersRef.current.framesProcessed,
                      decoderAttempts: diagCountersRef.current.decoderAttempts,
                      lastDecoderError: res.error || 'No code detected in frame yet',
                    }));
                  }
                }
              }
            } catch (tickErr) {
              setDiag((prev) => ({
                ...prev,
                lastDecoderError: redactDiagnosticText(tickErr?.message || tickErr?.name || 'Frame decode exception'),
              }));
            } finally {
              decodeInFlightRef.current = false;
            }
          }
        }

        if (streamRef.current && mountedRef.current) {
          scanTimerRef.current = setTimeout(runScanTick, 180);
        }
      };

      scanTimerRef.current = setTimeout(runScanTick, 150);
    } catch (err) {
      stopAllMediaTracks();
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      setDiag((prev) => ({
        ...prev,
        cameraStatus: denied ? 'denied' : 'error',
        videoReady: 'Stopped',
        lastDecoderError: redactDiagnosticText(err?.message || err?.name || 'Camera initialization failed'),
      }));
      if (denied) {
        setCamError('Camera permission denied. Allow camera access in browser settings or upload an image below.');
      } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
        setCamError('No webcam or external camera detected on this device.');
      } else if (err?.name === 'NotReadableError' || err?.name === 'TrackStartError') {
        setCamError('Camera is currently in use by another application. Close the other app or select another camera.');
      } else {
        setCamError(`Unable to start camera (${err?.message || 'hardware error'}). Upload an image below instead.`);
      }
    }
  };

  const handleSwitchCamera = async () => {
    if (devices.length < 2) return;
    const idx = devices.findIndex((d) => d.deviceId === selectedDeviceId);
    const nextDevice = devices[(idx + 1) % devices.length];
    setSelectedDeviceId(nextDevice.deviceId);
    if (scanning) {
      await startCamera(nextDevice.deviceId);
    }
  };

  const handleResolutionChange = async (nextKey) => {
    setResolutionKey(nextKey);
    if (scanning) {
      await startCamera(selectedDeviceId, nextKey);
    }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || !torchSupported) return;
    const nextVal = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: nextVal }] });
      setTorchOn(nextVal);
    } catch {
      toast.error('Flashlight control is unavailable on this camera.');
    }
  };

  const handleTapFocus = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track?.getCapabilities || !track?.applyConstraints) return;
    if (!focusSupported) {
      toast('Autofocus constraints are not exposed by this webcam — hold code steady ~30 cm away.', { icon: 'ℹ️' });
      return;
    }
    try {
      const caps = track.getCapabilities();
      if (Array.isArray(caps.focusMode)) {
        if (caps.focusMode.includes('single-shot')) {
          await track.applyConstraints({ advanced: [{ focusMode: 'single-shot' }] });
        }
        if (caps.focusMode.includes('continuous')) {
          setTimeout(() => {
            track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
          }, 350);
        }
        toast('Refocusing camera…', { icon: '🎯' });
      }
    } catch {
      toast('Focus adjustment unsupported by this camera driver.');
    }
  };

  const handleScanAgain = () => {
    lastDetectedRef.current = { text: '', ts: 0 };
    setLastDetectionInfo(null);
    setDetectedHighlight(null);
    setGuidanceMsg('');
    if (paused) setPaused(false);
    if (!scanning) {
      startCamera();
    } else {
      setStage('Searching for code');
    }
  };

  const handleZoomChange = async (val) => {
    const num = Number(val);
    setZoomLevel(num);
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || !zoomCaps) return;
    try {
      await track.applyConstraints({ advanced: [{ zoom: num }] });
    } catch {
      // ignore unsupported zoom step
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && modalBoxRef.current?.requestFullscreen) {
        await modalBoxRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore fullscreen errors
    }
  };

  const captureFramePhoto = async () => {
    if (!videoRef.current || videoRef.current.readyState < 2) {
      toast.error('Start the camera first to capture a frame.');
      return;
    }
    const v = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth || 1280;
    canvas.height = v.videoHeight || 720;
    canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera-capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
        const previewUrl = URL.createObjectURL(file);
        clearCapturedPhoto();
        setGuidanceMsg('');

        const decodeRes = await decodeBarcodeOrQrFromImage(file, { scanMode });
        setCapturedPhoto({ file, previewUrl, decodeRes });

        if (decodeRes.ok) {
          setStage('Code detected');
          toast.success(`Captured & decoded (${decodeRes.format})`);
          onCapturedPhoto?.(file, decodeRes);
          handleDetectionHit(decodeRes);
        } else {
          setStage('Captured frame (no code auto-decoded)');
          setGuidanceMsg(
            'No barcode or QR decoded from this frame. Improve lighting, hold the code ~25–35 cm back from the lens, avoid screen glare, or submit photo for OCR analysis.'
          );
          onCapturedPhoto?.(file, null);
        }
      },
      'image/jpeg',
      0.92
    );
  };

  const handleImageFallback = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setGuidanceMsg('');
    setCamError('');
    setStage('Analyzing uploaded image');
    const res = await decodeBarcodeOrQrFromImage(file, { scanMode });
    if (res.ok) {
      onCapturedPhoto?.(file, res);
      handleDetectionHit(res);
    } else {
      setCamError(res.error);
      setDiag((prev) => ({ ...prev, lastDecoderError: redactDiagnosticText(res.error) }));
      onCapturedPhoto?.(file, null);
      setStage('Camera ready');
    }
  };

  if (!isOpen) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4">
      <div ref={modalBoxRef} className="surface-card max-w-2xl w-full p-4 sm:p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-bold">{title}</h3>
            <div className="text-[11px] font-mono text-cyan-400">Status: {stage}</div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onToggleContinuous && (
              <button
                type="button"
                onClick={onToggleContinuous}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  continuousMode ? 'bg-cyan-600/20 border-cyan-500/40 text-cyan-300' : ''
                }`}
                style={{ borderColor: continuousMode ? undefined : 'var(--border-subtle)' }}
              >
                {continuousMode ? 'Continuous Retail: ON' : 'Continuous Retail: OFF'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              className="p-1.5 rounded-lg border hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
              title={soundEnabled ? 'Mute beep' : 'Enable beep'}
              aria-label="Toggle scan beep"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-cyan-400" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setVibrateEnabled((v) => !v)}
              className="px-2 py-1 rounded-lg border text-[10px] hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {vibrateEnabled ? 'Vibe: ON' : 'Vibe: OFF'}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="p-1.5 rounded-lg border hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
              aria-label="Toggle fullscreen preview"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                stopAllMediaTracks();
                onClose();
              }}
              className="p-1.5 rounded-lg hover:bg-slate-800/50 cursor-pointer"
              aria-label="Close scanner modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Camera & Resolution Selection */}
        <div className="flex flex-wrap gap-2">
          {devices.length > 0 && (
            <select
              aria-label="Select camera"
              value={selectedDeviceId}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              className="flex-1 min-w-[160px] px-3 py-2 rounded-xl border text-xs"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            >
              {devices.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Camera ${i + 1}`}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Select camera resolution"
            value={resolutionKey}
            onChange={(e) => handleResolutionChange(e.target.value)}
            className="px-3 py-2 rounded-xl border text-xs"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          >
            {RESOLUTION_PRESETS.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
          {devices.length > 1 && (
            <button
              type="button"
              onClick={handleSwitchCamera}
              className="px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <SwitchCamera className="w-4 h-4 text-purple-400" /> Switch Camera
            </button>
          )}
        </div>

        {/* Primary Controls */}
        <div className="flex flex-wrap gap-2 items-center">
          {!scanning ? (
            <button
              type="button"
              onClick={() => startCamera()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-4 h-4" /> Start Camera
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={stopAllMediaTracks}
                className="px-3.5 py-2 rounded-xl bg-red-600/20 border border-red-500/40 text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <StopCircle className="w-4 h-4" /> Stop Camera
              </button>
              <button
                type="button"
                onClick={captureFramePhoto}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Aperture className="w-4 h-4" /> Capture Photo
              </button>
              {continuousMode && (
                <button
                  type="button"
                  onClick={() => {
                    setPaused((p) => !p);
                    setStage((s) => (s === 'Paused' ? 'Searching for code' : 'Paused'));
                  }}
                  className="px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {paused ? <Play className="w-3.5 h-3.5 text-emerald-400" /> : <Pause className="w-3.5 h-3.5 text-amber-400" />}
                  {paused ? 'Resume' : 'Pause'}
                </button>
              )}
              {torchSupported && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    torchOn ? 'bg-amber-500/20 border-amber-400 text-amber-300' : ''
                  }`}
                  style={{ borderColor: torchOn ? undefined : 'var(--border-subtle)' }}
                >
                  <Flashlight className="w-3.5 h-3.5" /> {torchOn ? 'Flash On' : 'Flash'}
                </button>
              )}
              <button
                type="button"
                onClick={handleScanAgain}
                className="px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <RotateCcw className="w-3.5 h-3.5 text-cyan-400" /> Scan Again
              </button>
            </>
          )}

          <label
            className="px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Upload className="w-4 h-4 text-cyan-400" /> Upload Barcode/QR Photo
            <input type="file" accept="image/*" onChange={handleImageFallback} className="hidden" />
          </label>
        </div>

        {/* Supported Hardware Zoom Slider */}
        {scanning && zoomCaps && (
          <div className="flex items-center gap-2 text-xs">
            <ZoomIn className="w-4 h-4 text-cyan-400" />
            <span>Zoom ({zoomLevel.toFixed(1)}x)</span>
            <input
              type="range"
              min={zoomCaps.min}
              max={zoomCaps.max}
              step={zoomCaps.step}
              value={zoomLevel}
              onChange={(e) => handleZoomChange(e.target.value)}
              className="flex-1"
            />
          </div>
        )}

        {camError && (
          <div role="alert" className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
            {camError}
          </div>
        )}

        {guidanceMsg && (
          <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
            {guidanceMsg}
          </div>
        )}

        {/* Live Video Preview + Reticle / Detection Box Overlay */}
        <div
          onClick={scanning ? handleTapFocus : undefined}
          title={scanning ? (focusSupported ? 'Tap video to autofocus' : 'Hold printed code ~30 cm steady') : undefined}
          className="relative rounded-xl overflow-hidden border bg-black aspect-video flex items-center justify-center cursor-pointer"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <video ref={videoRef} className="w-full h-full object-contain" autoPlay muted playsInline />
          {scanning && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={`w-72 h-44 rounded-xl border-2 transition-colors ${
                  detectedHighlight ? 'border-emerald-400 bg-emerald-500/10' : 'border-cyan-400/70 border-dashed'
                }`}
              />
            </div>
          )}
          {lastDetectionInfo && (
            <div className="absolute bottom-2 left-2 right-2 px-3 py-1.5 rounded-lg bg-emerald-950/90 border border-emerald-500/50 text-emerald-200 text-xs flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 truncate">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <strong>{lastDetectionInfo.format}:</strong>
                <span className="font-mono truncate">{lastDetectionInfo.text}</span>
              </span>
              {continuousMode && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleScanAgain();
                  }}
                  className="ml-2 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold shrink-0 cursor-pointer"
                >
                  Scan Next Product
                </button>
              )}
            </div>
          )}
        </div>

        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          Tip: Laptop webcams with fixed focus often blur below ~25 cm. Hold small book, retail, or bill barcodes 25–35 cm back inside the dashed frame, or switch to Full HD 1920×1080.
        </div>

        {/* Captured Photo Preview & Actions */}
        {capturedPhoto && (
          <div className="p-3 rounded-xl border flex flex-wrap items-center gap-3" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
            <img src={capturedPhoto.previewUrl} alt="Captured camera frame" className="w-28 h-20 object-cover rounded-lg border" style={{ borderColor: 'var(--border-subtle)' }} />
            <div className="flex-1 min-w-0 space-y-1 text-xs">
              <div className="font-semibold">Captured Camera Photograph</div>
              <div style={{ color: 'var(--text-secondary)' }}>
                {capturedPhoto.decodeRes?.ok
                  ? `Decoded ${capturedPhoto.decodeRes.format}: ${capturedPhoto.decodeRes.text}`
                  : 'Attached for OCR / product evidence analysis (no QR/barcode auto-decoded).'}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    clearCapturedPhoto();
                    if (!scanning) startCamera();
                  }}
                  className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-slate-800/40 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <RotateCcw className="w-3 h-3" /> Retake Photo
                </button>
                <button
                  type="button"
                  onClick={clearCapturedPhoto}
                  className="px-2.5 py-1 rounded-lg border text-[11px] text-red-400 inline-flex items-center gap-1 hover:bg-red-500/10 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <Trash2 className="w-3 h-3" /> Remove
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Real-Time Developer Diagnostic Panel */}
        <div className="rounded-xl border" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
          <button
            type="button"
            aria-expanded={diagOpen}
            onClick={() => setDiagOpen((o) => !o)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 text-cyan-400">
              <Activity className="w-3.5 h-3.5" /> Real-Time Developer Diagnostics
            </span>
            <span className="inline-flex items-center gap-2 text-[11px] font-mono" style={{ color: 'var(--text-secondary)' }}>
              <span>Frames: {diag.framesProcessed}</span>
              {diagOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>
          {diagOpen && (
            <div className="px-3.5 pb-3 pt-1 border-t grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] font-mono" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
              <div><strong>Camera Status:</strong> {diag.cameraStatus}</div>
              <div><strong>Video Ready:</strong> {diag.videoReady}</div>
              <div><strong>Actual Resolution:</strong> {diag.actualResolution}</div>
              <div><strong>Frames Processed:</strong> {diag.framesProcessed}</div>
              <div><strong>Decoder Attempts:</strong> {diag.decoderAttempts}</div>
              <div><strong>Auto Lookup Status:</strong> {diag.automaticLookupStatus}</div>
              <div><strong>Backend Response:</strong> {diag.backendResponseStatus}</div>
              <div><strong>Hardware Torch / Zoom:</strong> {torchSupported ? 'Torch' : 'No Torch'} / {zoomCaps ? 'Zoom' : 'No Zoom'}</div>
              <div className="sm:col-span-2"><strong>Active Decoder:</strong> {diag.activeDecoder}</div>
              <div className="sm:col-span-2"><strong>Supported Formats:</strong> {ALL_FORMAT_LABELS.join(', ')}</div>
              <div className="sm:col-span-2"><strong>Last Successful Detection:</strong> {diag.lastDetection}</div>
              <div className="sm:col-span-2"><strong>Last Decoder Error:</strong> {diag.lastDecoderError}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
