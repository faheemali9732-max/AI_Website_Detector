import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Upload,
  Camera,
  ClipboardPaste,
  ZoomIn,
  Trash2,
  RefreshCw,
  ScanText,
  QrCode,
  X,
  Loader2,
  Image as ImageIcon,
} from 'lucide-react';
import { computeFileSha256Hex, extractTextWithOcr } from '../../utils/ocrProcessor';
import { decodeBarcodeOrQrFromImage } from '../../utils/codeDecoder';

const DEFAULT_CATEGORIES = [
  'Brand logo',
  'Packaging photo',
  'QR code',
  'Authenticity label',
  'Serial number label',
  'Purchase receipt',
  'Price tag',
  'Advertisement screenshot',
  'Supporting document',
];

const ALLOWED_IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function compressLargeImageIfNeeded(file, maxSide = 1600, quality = 0.84) {
  if (!file || file.size <= 1.8 * 1024 * 1024 || typeof document === 'undefined' || typeof window?.createImageBitmap !== 'function') {
    return file;
  }
  try {
    const bmp = await window.createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width || 1, bmp.height || 1));
    const w = Math.max(1, Math.round((bmp.width || 1) * scale));
    const h = Math.max(1, Math.round((bmp.height || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')?.drawImage(bmp, 0, 0, w, h);
    if (typeof bmp.close === 'function') bmp.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size < file.size) {
      return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg', lastModified: Date.now() });
    }
  } catch {
    // Preserve original file if canvas compression is unavailable
  }
  return file;
}

export default function ProofPhotoUpload({
  title = 'Proof Photo & Supporting Evidence Upload',
  subtitle = 'Drag & drop, browse, paste screenshot (Ctrl+V), or capture via camera.',
  files = [],
  onChange,
  allowedCategories = DEFAULT_CATEGORIES,
  maxFiles = 5,
  maxSizeMb = 10,
  acceptExtraMime = [],
  enableOcr = true,
  ocrText = '',
  onOcrTextChange,
  onEntitiesExtracted,
  enableCodeDecode = false,
  onCodeDecoded,
  autoDecodeOnUpload = false,
  autoOcrOnCapture = false,
  autoOcrOnUpload = false,
}) {
  const fileInputRef = useRef(null);
  const replaceIdxRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [zoomSrc, setZoomSrc] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [camDevices, setCamDevices] = useState([]);
  const [camDeviceId, setCamDeviceId] = useState('');
  const [capturedPreview, setCapturedPreview] = useState(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrLang, setOcrLang] = useState('eng');

  const stopCamera = () => {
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
    setCapturedPreview((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setCameraOpen(false);
  };

  useEffect(() => () => stopCamera(), []);

  const runPostAddAutomation = async (newItems, { fromCapture = false, baseFiles = [] } = {}) => {
    const knownHashes = new Set(baseFiles.map((x) => x.fileHash).filter(Boolean));
    for (const prev of baseFiles) {
      if (!prev.fileHash && prev.file) {
        const h = await computeFileSha256Hex(prev.file);
        if (h) {
          prev.fileHash = h;
          knownHashes.add(h);
        }
      }
    }

    const dedupRemovedIds = new Set();
    for (const item of newItems) {
      if (item.file && !item.fileHash) {
        const h = await computeFileSha256Hex(item.file);
        if (h && knownHashes.has(h)) {
          dedupRemovedIds.add(item.id);
          toast(`Duplicate image "${item.file.name}" suppressed (identical file content).`, { icon: 'ℹ️' });
          continue;
        }
        if (h) {
          item.fileHash = h;
          knownHashes.add(h);
        }
      }

      if (enableCodeDecode && autoDecodeOnUpload && item.previewUrl && item.file) {
        const res = await decodeBarcodeOrQrFromImage(item.file);
        if (res.ok) {
          onCodeDecoded?.(res);
          toast.success(`Auto-decoded (${res.format}): ${res.text.slice(0, 40)}`);
        }
      }
      const shouldRunOcr = enableOcr && item.previewUrl && item.file && ((autoOcrOnCapture && fromCapture) || (autoOcrOnUpload && !fromCapture));
      if (shouldRunOcr) {
        setOcrLoading(true);
        setOcrProgress(0);
        const ocrRes = await extractTextWithOcr(item.file, { lang: ocrLang, onProgress: setOcrProgress });
        setOcrLoading(false);
        if (ocrRes.ok) {
          const nextText = ocrText ? `${ocrText}\n\n${ocrRes.text}` : ocrRes.text;
          onOcrTextChange?.(nextText);
          onEntitiesExtracted?.(ocrRes.entities, ocrRes.text);
          toast.success(
            fromCapture
              ? 'Captured frame OCR extracted — fields auto-populated for review.'
              : 'Image OCR extracted — text & bill/product fields populated.'
          );
        }
      }
    }
    if (dedupRemovedIds.size > 0) {
      const cleaned = [...baseFiles, ...newItems].filter((x) => !dedupRemovedIds.has(x.id));
      onChange(cleaned);
    }
  };

  const addFiles = async (incomingList, opts = {}) => {
    setUploadError('');
    const list = Array.from(incomingList || []);
    if (!list.length) return;

    const existingSigs = new Set(files.map((item) => item.fileSig).filter(Boolean));
    const accepted = [];
    for (const rawFile of list) {
      const isAllowedImg = ALLOWED_IMAGE_MIME.has(rawFile.type);
      const isAllowedExtra = acceptExtraMime.includes(rawFile.type) || rawFile.name.toLowerCase().endsWith('.eml');
      if (!isAllowedImg && !isAllowedExtra) {
        setUploadError(`Unsupported format for "${rawFile.name}". Allowed: PNG, JPG, JPEG, WEBP${acceptExtraMime.length ? ', EML/PDF' : ''}.`);
        continue;
      }
      const f = isAllowedImg && rawFile.size > 1.8 * 1024 * 1024 ? await compressLargeImageIfNeeded(rawFile) : rawFile;
      if (f.size > maxSizeMb * 1024 * 1024) {
        setUploadError(`"${f.name}" exceeds maximum size of ${maxSizeMb} MB.`);
        continue;
      }
      const fileSig = `${f.name}:${f.size}:${f.lastModified}`;
      if (replaceIdxRef.current === null && existingSigs.has(fileSig)) {
        toast(`Duplicate image "${f.name}" suppressed (already attached).`, { icon: 'ℹ️' });
        continue;
      }
      existingSigs.add(fileSig);
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file: f,
        fileSig,
        previewUrl: isAllowedImg ? URL.createObjectURL(f) : null,
        category: allowedCategories[0] || 'Supporting document',
        sizeLabel: formatBytes(f.size),
      });
    }

    if (!accepted.length) return;

    if (replaceIdxRef.current !== null) {
      const idx = replaceIdxRef.current;
      replaceIdxRef.current = null;
      const next = [...files];
      if (next[idx]?.previewUrl) URL.revokeObjectURL(next[idx].previewUrl);
      next[idx] = accepted[0];
      onChange(next);
      runPostAddAutomation([accepted[0]], { ...opts, baseFiles: next.filter((x) => x.id !== accepted[0].id) });
      return;
    }

    const combined = [...files, ...accepted].slice(0, maxFiles);
    if (files.length + accepted.length > maxFiles) {
      toast(`Maximum ${maxFiles} evidence files allowed.`, { icon: 'ℹ️' });
    }
    onChange(combined);
    runPostAddAutomation(accepted, { ...opts, baseFiles: files });
  };

  const handleRemove = (idx) => {
    const next = [...files];
    if (next[idx]?.previewUrl) URL.revokeObjectURL(next[idx].previewUrl);
    next.splice(idx, 1);
    onChange(next);
  };

  const handlePaste = async (e) => {
    const items = e.clipboardData?.items || [];
    const pastedFiles = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length) {
      e.preventDefault();
      addFiles(pastedFiles);
      toast.success('Screenshot pasted from clipboard');
    }
  };

  const handlePasteFromClipboardButton = async () => {
    if (!navigator.clipboard?.read) {
      toast('Press Ctrl+V inside the upload area to paste a clipboard image.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const collected = [];
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          collected.push(new File([blob], `clipboard-${Date.now()}.png`, { type: imgType }));
        }
      }
      if (collected.length) {
        addFiles(collected);
        toast.success('Clipboard image added');
      } else {
        toast.error('No image found on clipboard.');
      }
    } catch {
      toast('Clipboard permission denied; use Ctrl+V in the upload area.');
    }
  };

  const openCamera = async (overrideDeviceId) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setUploadError('Camera capture is not supported in this browser.');
      return;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCapturedPreview((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    const targetId = typeof overrideDeviceId === 'string' ? overrideDeviceId : camDeviceId;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: targetId ? { deviceId: { exact: targetId } } : { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      if (navigator.mediaDevices.enumerateDevices) {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const cams = devs.filter((d) => d.kind === 'videoinput');
        setCamDevices(cams);
        if (cams.length && !targetId) setCamDeviceId(cams[0].deviceId);
      }
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch (err) {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow access or upload an image.'
          : err?.name === 'NotFoundError'
            ? 'No webcam or camera device found.'
            : 'Camera unavailable or in use by another app.';
      setUploadError(msg);
    }
  };

  const switchInlineCamera = async () => {
    if (camDevices.length < 2) return;
    const idx = camDevices.findIndex((d) => d.deviceId === camDeviceId);
    const nextCam = camDevices[(idx + 1) % camDevices.length];
    setCamDeviceId(nextCam.deviceId);
    await openCamera(nextCam.deviceId);
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const v = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth || 1280;
    canvas.height = v.videoHeight || 720;
    canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          const capturedFile = new File([blob], `camera-capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
          const previewUrl = URL.createObjectURL(capturedFile);
          setCapturedPreview({ file: capturedFile, previewUrl });
          toast.success('Photo captured — preview below to Use or Retake');
        }
      },
      'image/jpeg',
      0.92
    );
  };

  const useCapturedPhoto = () => {
    if (!capturedPreview?.file) return;
    const fileToAdd = capturedPreview.file;
    addFiles([fileToAdd], { fromCapture: true });
    stopCamera();
  };

  const runOcrOnItem = async (item) => {
    if (!item?.file) return;
    setOcrLoading(true);
    setOcrProgress(0);
    const res = await extractTextWithOcr(item.file, { lang: ocrLang, onProgress: setOcrProgress });
    setOcrLoading(false);
    if (res.ok) {
      const nextText = ocrText ? `${ocrText}\n\n${res.text}` : res.text;
      onOcrTextChange?.(nextText);
      onEntitiesExtracted?.(res.entities, res.text);
      toast.success('OCR text extracted — please review & edit below if needed.');
    } else {
      toast.error(res.error);
    }
  };

  const runDecodeOnItem = async (item) => {
    const res = await decodeBarcodeOrQrFromImage(item.file);
    if (res.ok) {
      onCodeDecoded?.(res);
      toast.success(`Decoded (${res.format}): ${res.text.slice(0, 40)}`);
    } else {
      toast.error(res.error);
    }
  };

  const acceptAttr = ['image/png', 'image/jpeg', 'image/webp', ...acceptExtraMime].join(',');

  return (
    <div
      onPaste={handlePaste}
      className="p-4 rounded-xl border space-y-3"
      style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold flex items-center gap-1.5 text-cyan-400">
            <ImageIcon className="w-4 h-4" /> {title}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            {subtitle}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              replaceIdxRef.current = null;
              fileInputRef.current?.click();
            }}
            className="px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-800/40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Upload className="w-3.5 h-3.5 text-cyan-400" /> Browse
          </button>
          <button
            type="button"
            onClick={openCamera}
            className="px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-800/40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Camera className="w-3.5 h-3.5 text-purple-400" /> Camera
          </button>
          <button
            type="button"
            onClick={handlePasteFromClipboardButton}
            className="px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-800/40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <ClipboardPaste className="w-3.5 h-3.5 text-blue-400" /> Paste
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={acceptAttr}
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          addFiles(e.dataTransfer.files);
        }}
        onClick={() => {
          replaceIdxRef.current = null;
          fileInputRef.current?.click();
        }}
        className={`p-4 rounded-xl border-2 border-dashed text-center text-xs cursor-pointer transition ${
          dragActive ? 'border-cyan-400 bg-cyan-500/10' : 'hover:border-cyan-500/50'
        }`}
        style={{ borderColor: dragActive ? undefined : 'var(--border-subtle)', color: 'var(--text-secondary)' }}
      >
        Drop PNG, JPG, JPEG, or WEBP evidence files here (max {maxFiles} files, {maxSizeMb} MB each) — or paste screenshot with Ctrl+V.
      </div>

      {uploadError && (
        <div role="alert" className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
          {uploadError}
        </div>
      )}

      {/* Camera Capture Box */}
      {cameraOpen && (
        <div className="p-3 rounded-xl border space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
          {!capturedPreview ? (
            <>
              <video ref={videoRef} className="w-full max-w-sm rounded-lg" muted playsInline />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={capturePhoto} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer">
                  Capture Photo
                </button>
                {camDevices.length > 1 && (
                  <button type="button" onClick={switchInlineCamera} className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer" style={{ borderColor: 'var(--border-subtle)' }}>
                    Switch Camera
                  </button>
                )}
                <button type="button" onClick={stopCamera} className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer" style={{ borderColor: 'var(--border-subtle)' }}>
                  Stop Camera
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <img src={capturedPreview.previewUrl} alt="Captured frame preview" className="w-full max-w-sm rounded-lg border" style={{ borderColor: 'var(--border-subtle)' }} />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={useCapturedPhoto} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                  Use &amp; Analyze Photo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(capturedPreview.previewUrl);
                    setCapturedPreview(null);
                  }}
                  className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Retake Photo
                </button>
                <button type="button" onClick={stopCamera} className="px-3 py-1.5 rounded-lg border text-xs text-red-400 cursor-pointer" style={{ borderColor: 'var(--border-subtle)' }}>
                  Remove
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Uploaded Items Grid */}
      {files.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {files.map((item, idx) => (
            <div
              key={item.id}
              className="p-2.5 rounded-xl border flex gap-3 items-start"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              {item.previewUrl ? (
                <button type="button" onClick={() => setZoomSrc(item.previewUrl)} className="relative group shrink-0 cursor-pointer">
                  <img src={item.previewUrl} alt={item.file.name} className="w-16 h-16 object-cover rounded-lg border border-slate-700" />
                  <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 rounded-lg flex items-center justify-center transition">
                    <ZoomIn className="w-4 h-4 text-white" />
                  </span>
                </button>
              ) : (
                <div className="w-16 h-16 rounded-lg border flex items-center justify-center text-[10px] font-mono shrink-0" style={{ borderColor: 'var(--border-subtle)' }}>
                  FILE
                </div>
              )}

              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="text-xs font-semibold truncate">{item.file.name}</div>
                <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                  {item.sizeLabel}
                </div>
                <select
                  aria-label="Evidence category"
                  value={item.category}
                  onChange={(e) => {
                    const next = [...files];
                    next[idx] = { ...next[idx], category: e.target.value };
                    onChange(next);
                  }}
                  className="w-full px-2 py-1 rounded-lg border text-[11px]"
                  style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                >
                  {allowedCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {enableOcr && item.previewUrl && (
                    <button
                      type="button"
                      disabled={ocrLoading}
                      onClick={() => runOcrOnItem(item)}
                      className="px-2 py-1 rounded bg-cyan-600/20 text-cyan-300 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {ocrLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <ScanText className="w-3 h-3" />}
                      Extract OCR
                    </button>
                  )}
                  {enableCodeDecode && item.previewUrl && (
                    <button
                      type="button"
                      onClick={() => runDecodeOnItem(item)}
                      className="px-2 py-1 rounded bg-purple-600/20 text-purple-300 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <QrCode className="w-3 h-3" /> Decode QR/Barcode
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      replaceIdxRef.current = idx;
                      fileInputRef.current?.click();
                    }}
                    className="p-1 rounded border text-[10px] hover:bg-slate-800/40 cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                    title="Replace"
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(idx)}
                    className="p-1 rounded border text-red-400 hover:bg-red-500/10 cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                    title="Remove"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* OCR Review & Correction Area */}
      {enableOcr && onOcrTextChange && (
        <div className="space-y-1.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              OCR Extracted Text (Review &amp; Edit Before Analysis)
              {ocrLoading ? ` — Extracting (${ocrProgress}%)...` : ''}
            </label>
            <select
              aria-label="OCR language"
              value={ocrLang}
              onChange={(e) => setOcrLang(e.target.value)}
              className="px-2 py-1 rounded border text-[11px]"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <option value="eng">English OCR</option>
              <option value="urd">Urdu OCR</option>
              <option value="eng+urd">English + Urdu OCR</option>
            </select>
          </div>
          <textarea
            rows={2}
            value={ocrText}
            onChange={(e) => onOcrTextChange(e.target.value)}
            placeholder="Run 'Extract OCR' on an uploaded image or type/correct visible text (brand, model, serial, price, URLs)..."
            className="w-full p-2.5 rounded-xl border text-xs font-mono"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          />
        </div>
      )}

      {/* Zoom Modal */}
      {zoomSrc && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4" onClick={() => setZoomSrc(null)}>
          <button
            type="button"
            onClick={() => setZoomSrc(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-slate-900 text-white cursor-pointer"
            aria-label="Close zoom preview"
          >
            <X className="w-5 h-5" />
          </button>
          <img src={zoomSrc} alt="Evidence zoom preview" className="max-w-full max-h-[85vh] rounded-xl shadow-2xl" />
        </div>
      )}
    </div>
  );
}
