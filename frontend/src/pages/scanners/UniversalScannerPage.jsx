import React, { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Sparkles, Play, RotateCcw, Loader2, Mic, QrCode } from 'lucide-react';
import toast from 'react-hot-toast';
import { executeScan, lookupProductByCode, clearScanState } from '../../redux/slices/scannerSlice';
import ScanResultPanel from '../../components/common/ScanResultPanel';
import ProofPhotoUpload from '../../components/evidence/ProofPhotoUpload';
import BarcodeQrScannerModal from '../../components/evidence/BarcodeQrScannerModal';
import { extractTextWithOcr } from '../../utils/ocrProcessor';

const SCAN_OPTIONS = [
  { value: '', label: 'Auto-Detect Input Type (Recommended)' },
  { value: 'qr', label: 'QR Code / GS1 Digital Link' },
  { value: 'barcode', label: 'Product Barcode / GTIN / ISBN Lookup' },
  { value: 'utility_bill', label: 'Utility Bill (Pakistan / General)' },
  { value: 'website', label: 'Website / Domain' },
  { value: 'link', label: 'Shortened / Suspicious Link' },
  { value: 'product', label: 'Product Authenticity & Photo Evidence' },
  { value: 'price', label: 'Price Tag / Pricing Anomaly' },
  { value: 'brand', label: 'Brand Logo / Manufacturer Check' },
  { value: 'screenshot', label: 'Screenshot Phishing / Ad Analysis' },
  { value: 'document', label: 'Receipt / Invoice / Document' },
  { value: 'payment', label: 'Payment QR / Transfer Safety' },
  { value: 'phone', label: 'Phone Number' },
  { value: 'breach', label: 'Email Data Breach' },
  { value: 'message', label: 'SMS / WhatsApp / Scam Message' },
  { value: 'job', label: 'Suspicious Job Offer' },
  { value: 'investment', label: 'Investment Pitch / Crypto Ad' },
  { value: 'image', label: 'Image Forensics' },
  { value: 'file', label: 'Supported File Inspection' },
];

export default function UniversalScannerPage() {
  const dispatch = useDispatch();
  const { loading, activeScan, activeResult, error } = useSelector((s) => s.scanner);

  const [input, setInput] = useState('');
  const [preferredType, setPreferredType] = useState('');
  const [preferredCategory, setPreferredCategory] = useState('');
  const [formatHint, setFormatHint] = useState('');
  const [qrPayload, setQrPayload] = useState('');
  const [barcode, setBarcode] = useState('');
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
      prefCat = preferredCategory,
      fmtVal = formatHint,
      qrVal = qrPayload,
      bcVal = barcode,
      ocrVal = ocrText,
      filesVal = evidenceFiles,
    } = {}) => {
      if (filesVal.length > 0) {
        const fd = new FormData();
        if (inputVal.trim()) fd.append('input', inputVal.trim());
        if (prefVal) fd.append('preferredType', prefVal);
        if (prefCat) fd.append('preferredCategory', prefCat);
        if (fmtVal) fd.append('formatHint', fmtVal);
        if (qrVal.trim()) fd.append('qrPayload', qrVal.trim());
        if (bcVal.trim()) fd.append('barcode', bcVal.trim());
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
            preferredCategory: prefCat || undefined,
            formatHint: fmtVal || undefined,
            qrPayload: qrVal.trim() || undefined,
            barcode: bcVal.trim() || undefined,
            ocrText: ocrVal.trim() || undefined,
          },
        })
      );
    },
    [barcode, dispatch, evidenceFiles, formatHint, input, ocrText, preferredCategory, preferredType, qrPayload]
  );

  const runScan = (e) => {
    if (e) e.preventDefault();
    if (!input.trim() && !qrPayload.trim() && !barcode.trim() && !ocrText.trim() && evidenceFiles.length === 0) {
      toast.error('Enter text/URL/phone/barcode or upload a photo, screenshot, QR code, or document.');
      return;
    }
    dispatchUniversal();
  };

  const handleDecodedCode = async (res) => {
    const cleanedText = String(res.text || '').trim();
    const isPayment = /^(upi:|bitcoin:|ethereum:|pay:|raast:|iban:|000201)/i.test(cleanedText);
    const isIsbn10 = /^\d{9}[\dX]$/i.test(cleanedText.replace(/[-\s]/g, ''));
    const hasGs1Structure = /[\u001d]|^\](d2|C1|Q3|e0)|^\((?:00|01|02)\)/.test(cleanedText);
    const isBarcode =
      (/^\d{8,14}$/.test(cleanedText) ||
        isIsbn10 ||
        hasGs1Structure ||
        /EAN|UPC|CODE_128|CODE_39|ITF|DATA_MATRIX|PDF_417|CODABAR|AZTEC/i.test(res.format)) &&
      !isPayment;

    if (isPayment) {
      setQrPayload(cleanedText);
      setPreferredType('payment');
      toast.success('Payment QR detected — running Payment Safety analysis...');
      const act = await dispatchUniversal({ prefVal: 'payment', qrVal: cleanedText, bcVal: '' });
      return { ok: executeScan.fulfilled.match(act), status: executeScan.fulfilled.match(act) ? '200 OK (Payment scan)' : (act.payload || 'Error') };
    }

    if (isBarcode) {
      setBarcode(cleanedText);
      setFormatHint(res.format || '');
      setPreferredType('barcode');
      toast.success(`Barcode (${res.format}) decoded — retrieving catalog & classifying...`);
      const lookupAct = await dispatch(
        lookupProductByCode({ code: cleanedText, formatHint: res.format, ocrText, preferredCategory, kind: 'barcode' })
      );
      let nextOcr = ocrText;
      const isAmbiguous = /EAN_8|CODE_128|CODE_93|CODE_39|ITF|PDF_417|DATA_MATRIX/.test(res.format || '') || cleanedText.length <= 8;
      if (res.capturedFile && !nextOcr.trim() && (!lookupAct.payload?.productDetails?.found || isAmbiguous)) {
        const ocrRes = await extractTextWithOcr(res.capturedFile, { lang: 'eng' });
        if (ocrRes.ok && ocrRes.text) {
          nextOcr = ocrRes.text;
          setOcrText(ocrRes.text);
          toast.success('Extracted label/bill context from live camera frame.');
        }
      }
      const act = await dispatchUniversal({ prefVal: 'barcode', fmtVal: res.format || '', bcVal: cleanedText, qrVal: '', ocrVal: nextOcr });
      return { ok: executeScan.fulfilled.match(act), status: executeScan.fulfilled.match(act) ? '200 OK (Barcode scan)' : (act.payload || 'Error') };
    }

    setQrPayload(cleanedText);
    setPreferredType('qr');
    toast.success('QR code decoded — running QR & domain intelligence...');
    const act = await dispatchUniversal({ prefVal: 'qr', qrVal: cleanedText, bcVal: '' });
    return { ok: executeScan.fulfilled.match(act), status: executeScan.fulfilled.match(act) ? '200 OK (QR scan)' : (act.payload || 'Error') };
  };

  const handleOcrEntities = (entities, raw) => {
    if (!entities) return;
    if (entities.barcodes?.[0] && !barcode) setBarcode(entities.barcodes[0]);
    if (entities.urls?.[0] && !qrPayload && !input) setInput(entities.urls[0]);

    const suggestions = [];
    if (entities.isUtilityBillText) suggestions.push({ type: 'utility_bill', category: 'utility_bill_pk', label: 'Pakistan Utility Bill' });
    if (entities.prices?.length) suggestions.push({ type: 'price', label: 'Price Tag Check' });
    if (/invoice|receipt|subtotal|total/i.test(raw)) suggestions.push({ type: 'document', label: 'Receipt / Document' });
    if (entities.brandsDetected?.length) suggestions.push({ type: 'brand', label: 'Brand / Product Verification' });
    if (/\b(login|password|verify|otp|suspended)\b/i.test(raw)) suggestions.push({ type: 'screenshot', label: 'Screenshot Phishing' });
    setSuggestedCategories(
      suggestions.length > 0
        ? suggestions
        : [
            { type: 'product', category: 'retail_product', label: 'Retail Product' },
            { type: 'utility_bill', category: 'utility_bill_pk', label: 'Pakistan Utility Bill' },
            { type: 'barcode', category: 'book_isbn', label: 'Book / ISBN' },
            { type: 'screenshot', label: 'Screenshot' },
            { type: 'document', label: 'Document' },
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
              Enter any URL, text, email, phone number, barcode, OR scan/upload proof photos, screenshots, QR codes, or documents.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCodeScannerOpen(true)}
              className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <QrCode className="w-3.5 h-3.5 text-purple-400" /> Camera QR/Barcode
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
            placeholder="Paste URL, shortened link, phone number, email, barcode, SMS/WhatsApp message, or job/investment offer..."
            className="w-full p-4 rounded-xl border text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          />

          {(qrPayload || barcode) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {qrPayload && (
                <div className="p-2.5 rounded-lg border font-mono break-all" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
                  QR Payload: {qrPayload}
                </div>
              )}
              {barcode && (
                <div className="p-2.5 rounded-lg border font-mono" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
                  Barcode: {barcode}
                </div>
              )}
            </div>
          )}

          <ProofPhotoUpload
            title="Attach Proof Photos, Screenshots, QR Codes, Barcodes, or Documents (Optional)"
            files={evidenceFiles}
            onChange={(nextFiles) => {
              setEvidenceFiles(nextFiles);
              if (nextFiles.length > 0 && !preferredType && !qrPayload && !barcode) {
                setSuggestedCategories([
                  { type: 'product', label: 'Product Photo' },
                  { type: 'screenshot', label: 'Screenshot' },
                  { type: 'price', label: 'Price Tag' },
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

          {(suggestedCategories.length > 0 || activeResult?.classification?.uncertain) && (
            <div className="p-3 rounded-xl border text-xs flex flex-wrap items-center gap-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <span className="font-semibold text-cyan-400">
                {activeResult?.classification?.uncertain ? 'Confirm content category:' : 'Confirm detected upload category:'}
              </span>
              {(suggestedCategories.length > 0
                ? suggestedCategories
                : [
                    { type: 'barcode', category: 'retail_product', label: 'Retail Product' },
                    { type: 'barcode', category: 'food_beverage', label: 'Food & Beverages' },
                    { type: 'utility_bill', category: 'utility_bill_pk', label: 'Utility Bill' },
                    { type: 'barcode', category: 'book_isbn', label: 'Book / ISBN' },
                    { type: 'barcode', category: 'medicine_healthcare', label: 'Medicine / Healthcare' },
                    { type: 'barcode', category: 'cosmetics_care', label: 'Cosmetics / Care' },
                    { type: 'barcode', category: 'electronics_device', label: 'Electronics' },
                    { type: 'barcode', category: 'shipping_logistics', label: 'Shipping / Courier' },
                    { type: 'barcode', category: 'serial_internal', label: 'Serial / Internal Reference' },
                  ]
              ).map((sc) => {
                const isSelected = sc.category ? preferredCategory === sc.category : preferredType === sc.type;
                return (
                  <button
                    key={`${sc.type}-${sc.category || sc.label}`}
                    type="button"
                    onClick={() => {
                      setPreferredType(sc.type);
                      setPreferredCategory(sc.category || '');
                      dispatchUniversal({ prefVal: sc.type, prefCat: sc.category || '' });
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
