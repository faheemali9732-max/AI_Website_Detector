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
} from 'lucide-react';
import { createConfiguredCodeReader, decodeBarcodeOrQrFromImage, decodeCanvasFrame, normalizeFormatName } from '../../utils/codeDecoder';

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
  title = 'Live QR & Barcode Scanner',
  scanMode = 'all',
  continuousMode = false,
  onToggleContinuous,
  duplicateCooldownMs = 3500,
}) {
  const modalBoxRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const zxingControlsRef = useRef(null);
  const intervalRef = useRef(null);
  const lastDetectedRef = useRef({ text: '', ts: 0 });
  const pausedRef = useRef(false);

  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [scanning, setScanning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stage, setStage] = useState('Camera ready');
  const [camError, setCamError] = useState('');
  const [guidanceMsg, setGuidanceMsg] = useState('');

  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomCaps, setZoomCaps] = useState(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vibrateEnabled, setVibrateEnabled] = useState(true);

  const [detectedHighlight, setDetectedHighlight] = useState(null);
  const [lastDetectionInfo, setLastDetectionInfo] = useState(null);
  const [capturedPhoto, setCapturedPhoto] = useState(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const stopAllMediaTracks = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (zxingControlsRef.current) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // ignore
      }
      zxingControlsRef.current = null;
    }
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
    setZoomCaps(null);
    setScanning(false);
    setStage('Camera ready');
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
      if (cams.length && !selectedDeviceId) {
        const rear = cams.find((c) => /back|rear|environment/i.test(c.label));
        setSelectedDeviceId(rear ? rear.deviceId : cams[0].deviceId);
      }
    } catch {
      // ignore enumeration errors before permission
    }
  }, [selectedDeviceId]);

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
    const handleUnload = () => stopAllMediaTracks();
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      stopAllMediaTracks();
    };
  }, [isOpen, refreshDevices, stopAllMediaTracks, clearCapturedPhoto]);

  const handleDetectionHit = useCallback(
    (hit) => {
      if (!hit?.text || pausedRef.current) return;
      const now = Date.now();
      if (lastDetectedRef.current.text === hit.text && now - lastDetectedRef.current.ts < duplicateCooldownMs) {
        return;
      }
      lastDetectedRef.current = { text: hit.text, ts: now };

      const normalizedFmt = normalizeFormatName(hit.format);
      if (soundEnabled) playScanBeep();
      if (vibrateEnabled && navigator.vibrate) navigator.vibrate(75);

      setDetectedHighlight(hit.bounds || { boxFlash: true });
      setLastDetectionInfo({ text: hit.text, format: normalizedFmt, at: new Date().toLocaleTimeString() });
      setStage('Code detected');
      setGuidanceMsg('');
      toast.success(`Decoded (${normalizedFmt}): ${hit.text.slice(0, 42)}`);

      onDetected?.({ text: hit.text, format: normalizedFmt, bounds: hit.bounds || null });

      if (!continuousMode) {
        stopAllMediaTracks();
        onClose();
      } else {
        setTimeout(() => setDetectedHighlight(null), 1200);
      }
    },
    [continuousMode, duplicateCooldownMs, onClose, onDetected, soundEnabled, stopAllMediaTracks, vibrateEnabled]
  );

  const startCamera = async (overrideDeviceId) => {
    setCamError('');
    setGuidanceMsg('');
    setPaused(false);
    stopAllMediaTracks();

    if (typeof window !== 'undefined' && !window.isSecureContext && !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
      setCamError('Camera access requires HTTPS or localhost.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError('Camera capture is not supported in this browser. Upload a QR or barcode image instead.');
      return;
    }

    const targetId = overrideDeviceId !== undefined ? overrideDeviceId : selectedDeviceId;
    try {
      const constraints = {
        video: targetId
          ? { deviceId: { exact: targetId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      setScanning(true);
      setStage('Searching for code');

      await refreshDevices();

      const track = stream.getVideoTracks()[0];
      if (track?.getCapabilities) {
        const caps = track.getCapabilities();
        setTorchSupported(Boolean(caps.torch));
        if (caps.zoom && caps.zoom.max > caps.zoom.min) {
          setZoomCaps({ min: caps.zoom.min, max: caps.zoom.max, step: caps.zoom.step || 0.1 });
          setZoomLevel(track.getSettings?.().zoom || caps.zoom.min || 1);
        }
        if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
          track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      const reader = createConfiguredCodeReader(scanMode);
      try {
        const controls = await reader.decodeFromStream(stream, videoRef.current, (result) => {
          if (result && !pausedRef.current) {
            handleDetectionHit({
              text: result.getText(),
              format: result.getBarcodeFormat?.(),
              bounds: null,
            });
          }
        });
        zxingControlsRef.current = controls;
      } catch {
        // Fallback loop below handles decoding even if ZXing stream attach hits quirks
      }

      // Parallel periodic canvas loop (BarcodeDetector + jsQR inverted + ZXing single-frame)
      const canvas = document.createElement('canvas');
      intervalRef.current = setInterval(async () => {
        if (pausedRef.current || !videoRef.current || videoRef.current.readyState < 2) return;
        const v = videoRef.current;
        if (!v.videoWidth || !v.videoHeight) return;
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const res = await decodeCanvasFrame(canvas, { scanMode, reader });
        if (res.ok) handleDetectionHit(res);
      }, 240);
    } catch (err) {
      stopAllMediaTracks();
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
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
            'No barcode or QR decoded from this frame. Improve lighting, avoid screen glare, hold the code steady inside the frame, or submit photo for OCR/evidence analysis.'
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
    setStage('Analyzing uploaded image');
    const res = await decodeBarcodeOrQrFromImage(file, { scanMode });
    if (res.ok) {
      onCapturedPhoto?.(file, res);
      handleDetectionHit(res);
    } else {
      setCamError(res.error);
      onCapturedPhoto?.(file, null);
      setStage('Camera ready');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div
        ref={modalBoxRef}
        className="surface-card max-w-2xl w-full p-5 space-y-4 max-h-[92vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold">{title}</h3>
            <div className="text-[11px] font-mono text-cyan-400">Status: {stage}</div>
          </div>
          <div className="flex items-center gap-1.5">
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

        {/* Camera Selection */}
        {devices.length > 0 && (
          <div className="flex gap-2">
            <select
              aria-label="Select camera"
              value={selectedDeviceId}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border text-xs"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            >
              {devices.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Camera ${i + 1}`}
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
        )}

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
        <div className="relative rounded-xl overflow-hidden border bg-black aspect-video flex items-center justify-center" style={{ borderColor: 'var(--border-subtle)' }}>
          <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
          {scanning && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={`w-64 h-40 rounded-xl border-2 transition-colors ${
                  detectedHighlight ? 'border-emerald-400 bg-emerald-500/10' : 'border-cyan-400/60 border-dashed'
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
                  onClick={() => {
                    lastDetectedRef.current = { text: '', ts: 0 };
                    setLastDetectionInfo(null);
                    setStage('Searching for code');
                  }}
                  className="ml-2 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold shrink-0 cursor-pointer"
                >
                  Scan Next Product
                </button>
              )}
            </div>
          )}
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
      </div>
    </div>
  );
}
