import React, { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Sparkles, Play, RotateCcw, Loader2, Mic, QrCode } from 'lucide-react';
import toast from 'react-hot-toast';
import { executeScan, clearScanState } from '../../redux/slices/scannerSlice';
import ScanResultPanel from '../../components/common/ScanResultPanel';
import ProofPhotoUpload from '../../components/evidence/ProofPhotoUpload';
import BarcodeQrScannerModal from '../../components/evidence/BarcodeQrScannerModal';

const SCAN_OPTIONS = [
  { value: '', label: 'Auto-Detect Input Type (Recommended)' },
  { value: 'qr', label: 'QR Code / GS1 Digital Link' },
  { value: 'website', label: 'Website / Domain' },
  { value: 'link', label: 'Shortened / Suspicious Link' },
  { value: 'shopping', label: 'Shopping Scam Detector' },
  { value: 'brand', label: 'Brand Logo / Impersonation Check' },
  { value: 'screenshot', label: 'Screenshot Phishing / Ad Analysis' },
  { value: 'document', label: 'Receipt / Invoice / Document' },
  { value: 'payment', label: 'Payment QR / Transfer Safety' },
  { value: 'phone', label: 'Phone Number' },
  { value: 'breach', label: 'Email Data Breach' },
  { value: 'message', label: 'SMS / WhatsApp / Scam Message' },
  { value: 'job', label: 'Suspicious Job Offer' },
  { value: 'investment', label: 'Investment Pitch / Crypto Ad' },
  { value: 'file', label: 'Supported File Inspection' },
];

export default function UniversalScannerPage() {
  const dispatch = useDispatch();
  const { loading, activeScan, activeResult, error } = useSelector((s) => s.scanner);

  const [input, setInput] = useState('');
  const [preferredType, setPreferredType] = useState('');
  const [qrPayload, setQrPayload] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [ocrText, setOcrText] = useState('');
  const [codeScannerOpen, setCodeScannerOpen] = useState(false);
  const [suggestedCategories, setSuggestedCategories] = useState([]);

  useEffect(() => {
    dispatch(clearScanState());
  }, [dispatch]);

  const dispatchUniversal = useCallback(
    ({
      inputVal = input,
      prefVal = preferredType,
      qrVal = qrPayload,
      ocrVal = ocrText,
      filesVal = evidenceFiles,
    } = {}) => {
      if (filesVal.length > 0) {
        const fd = new FormData();
        if (inputVal.trim()) fd.append('input', inputVal.trim());
        if (prefVal) fd.append('preferredType', prefVal);
        if (qrVal.trim()) fd.append('qrPayload', qrVal.trim());
        if (ocrVal.trim()) fd.append('ocrText', ocrVal.trim());
        fd.append('evidenceCategories', JSON.stringify(filesVal.map((x) => x.category)));
        filesVal.forEach((x) => fd.append('evidenceFiles', x.file));
        return dispatch(executeScan({ endpoint: '/scans/universal', payload: fd, isFormData: true }));
      }

      return dispatch(
        executeScan({
          endpoint: '/scans/universal',
          payload: {
            input: inputVal.trim(),
            preferredType: prefVal || undefined,
            qrPayload: qrVal.trim() || undefined,
            ocrText: ocrVal.trim() || undefined,
          },
        })
      );
    },
    [dispatch, evidenceFiles, input, ocrText, preferredType, qrPayload]
  );

  const runScan = (e) => {
    if (e) e.preventDefault();
    if (!input.trim() && !qrPayload.trim() && !ocrText.trim() && evidenceFiles.length === 0) {
      toast.error('Enter text/URL/phone/email or upload a photo, screenshot, QR code, or document.');
      return;
    }
    dispatchUniversal();
  };

  const handleDecodedCode = async (res) => {
    const cleanedText = String(res.text || '').trim();
    const isPayment = /^(upi:|bitcoin:|ethereum:|pay:|raast:|iban:|000201)/i.test(cleanedText);

    if (isPayment) {
      setQrPayload(cleanedText);
      setPreferredType('payment');
      toast.success('Payment QR detected — running Payment Safety analysis...');
      const act = await dispatchUniversal({ prefVal: 'payment', qrVal: cleanedText });
      return { ok: executeScan.fulfilled.match(act), status: executeScan.fulfilled.match(act) ? '200 OK (Payment scan)' : (act.payload || 'Error') };
    }

    setQrPayload(cleanedText);
    setPreferredType('qr');
    toast.success('QR code decoded — running QR & domain intelligence...');
    const act = await dispatchUniversal({ prefVal: 'qr', qrVal: cleanedText });
    return { ok: executeScan.fulfilled.match(act), status: executeScan.fulfilled.match(act) ? '200 OK (QR scan)' : (act.payload || 'Error') };
  };

  const handleOcrEntities = (entities, raw) => {
    if (!entities) return;
    if (entities.urls?.[0] && !qrPayload && !input) setInput(entities.urls[0]);

    const suggestions = [];
    if (/invoice|receipt|subtotal|total/i.test(raw)) suggestions.push({ type: 'document', label: 'Receipt / Document' });
    if (entities.brandsDetected?.length) suggestions.push({ type: 'brand', label: 'Brand / Logo Check' });
    if (/\b(login|password|verify|otp|suspended)\b/i.test(raw)) suggestions.push({ type: 'screenshot', label: 'Screenshot Phishing' });
    setSuggestedCategories(
      suggestions.length > 0
        ? suggestions
        : [
            { type: 'screenshot', label: 'Screenshot' },
            { type: 'document', label: 'Document' },
            { type: 'brand', label: 'Brand Logo' },
            { type: 'shopping', label: 'Shopping Scam' },
          ]
    );
  };

  const handleVoiceInput = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error('Voice input is not supported in this browser.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.onresult = (evt) => {
      const transcript = evt.results?.[0]?.[0]?.transcript || '';
      setInput((prev) => `${prev} ${transcript}`.trim());
      toast.success('Voice input captured');
    };
    recognition.onerror = () => toast.error('Voice capture failed or permission denied.');
    recognition.start();
  };

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-cyan-400" />
              Universal AI Scanner
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              Enter any URL, text, email, or phone number, OR scan/upload proof photos, screenshots, QR codes, or documents.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCodeScannerOpen(true)}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <QrCode className="w-3.5 h-3.5 text-purple-400" /> Live QR Camera
            </button>
            <button
              type="button"
              onClick={handleVoiceInput}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Mic className="w-3.5 h-3.5 text-cyan-400" /> Voice Input
            </button>
          </div>
        </div>

        <form onSubmit={runScan} className="space-y-4">
          <textarea
            rows={3}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Paste URL, shortened link, phone number, email, SMS/WhatsApp message, or job/investment offer..."
            className="w-full p-4 rounded-xl border text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          />

          {qrPayload && (
            <div className="p-2.5 rounded-lg border text-xs font-mono break-all" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              QR Payload: {qrPayload}
            </div>
          )}

          <ProofPhotoUpload
            title="Attach Proof Photos, Screenshots, QR Codes, or Documents (Optional)"
            files={evidenceFiles}
            onChange={(nextFiles) => {
              setEvidenceFiles(nextFiles);
              if (nextFiles.length > 0 && !preferredType && !qrPayload) {
                setSuggestedCategories([
                  { type: 'screenshot', label: 'Screenshot' },
                  { type: 'brand', label: 'Brand Logo' },
                  { type: 'document', label: 'Receipt / Document' },
                ]);
              }
            }}
            acceptExtraMime={['application/pdf', 'text/plain', 'message/rfc822']}
            enableOcr
            ocrText={ocrText}
            onOcrTextChange={setOcrText}
            onEntitiesExtracted={handleOcrEntities}
            autoOcrOnCapture
            autoOcrOnUpload
            enableCodeDecode
            autoDecodeOnUpload
            onCodeDecoded={handleDecodedCode}
          />

          {suggestedCategories.length > 0 && (
            <div className="p-3 rounded-xl border text-xs flex flex-wrap items-center gap-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <span className="font-semibold text-cyan-400">Confirm detected upload category:</span>
              {suggestedCategories.map((sc) => {
                const isSelected = preferredType === sc.type;
                return (
                  <button
                    key={`${sc.type}-${sc.label}`}
                    type="button"
                    onClick={() => {
                      setPreferredType(sc.type);
                      dispatchUniversal({ prefVal: sc.type });
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                      isSelected ? 'bg-blue-600 text-white border-blue-500' : 'hover:bg-slate-800/40'
                    }`}
                    style={{ borderColor: isSelected ? undefined : 'var(--border-subtle)' }}
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              aria-label="Scan type selection"
              value={preferredType}
              onChange={(e) => setPreferredType(e.target.value)}
              className="px-3 py-2 rounded-xl border text-xs font-medium"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            >
              {SCAN_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2">
              {activeScan && (
                <button
                  type="button"
                  onClick={() => runScan()}
                  className="px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Retry
                </button>
              )}
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                {loading ? 'Analyzing...' : 'Run AI Analysis'}
              </button>
            </div>
          </div>
        </form>

        {error && (
          <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
            {error}
          </div>
        )}
      </div>

      {activeScan && activeResult && <ScanResultPanel scan={activeScan} result={activeResult} />}

      <BarcodeQrScannerModal
        isOpen={codeScannerOpen}
        onClose={() => setCodeScannerOpen(false)}
        onCapturedPhoto={(file) => {
          setEvidenceFiles((prev) => [
            ...prev.slice(0, 4),
            { id: `${Date.now()}-cap`, file, previewUrl: URL.createObjectURL(file), category: 'Supporting document', sizeLabel: `${(file.size / 1024).toFixed(1)} KB` },
          ]);
        }}
        onDetected={handleDecodedCode}
      />
    </div>
  );
}
