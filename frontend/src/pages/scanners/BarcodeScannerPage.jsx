import React, { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Barcode,
  Camera,
  Loader2,
  Play,
  PackageCheck,
  RefreshCw,
  Trash2,
  ScanLine,
  Clock,
} from 'lucide-react';
import { executeScan, lookupProductByCode, clearScanState } from '../../redux/slices/scannerSlice';
import ScanResultPanel from '../../components/common/ScanResultPanel';
import ProofPhotoUpload from '../../components/evidence/ProofPhotoUpload';
import BarcodeQrScannerModal from '../../components/evidence/BarcodeQrScannerModal';
import { decodeBarcodeOrQrFromImage } from '../../utils/codeDecoder';
import { extractTextWithOcr } from '../../utils/ocrProcessor';

const FORMAT_HINTS = [
  { value: '', label: 'Auto-Detect Format' },
  { value: 'UPC_A', label: 'UPC-A (12 digits)' },
  { value: 'UPC_E', label: 'UPC-E (8 digits)' },
  { value: 'EAN_13', label: 'EAN-13 (13 digits)' },
  { value: 'EAN_8', label: 'EAN-8 (8 digits)' },
  { value: 'GTIN_14', label: 'GTIN-14 (14 digits)' },
  { value: 'ISBN_10', label: 'ISBN-10 (Book)' },
  { value: 'CODE_128', label: 'Code 128 (Alphanumeric)' },
  { value: 'CODE_93', label: 'Code 93' },
  { value: 'CODE_39', label: 'Code 39' },
  { value: 'ITF', label: 'ITF (Interleaved 2 of 5)' },
  { value: 'DATA_MATRIX', label: 'Data Matrix' },
  { value: 'PDF_417', label: 'PDF417' },
  { value: 'CODABAR', label: 'Codabar' },
  { value: 'AZTEC', label: 'Aztec' },
];

export default function BarcodeScannerPage() {
  const dispatch = useDispatch();
  const { loading, activeScan, activeResult, error, lookupLoading, lookupResult } = useSelector((s) => s.scanner);

  const [barcode, setBarcode] = useState('');
  const [formatHint, setFormatHint] = useState('');
  const [claimedBrand, setClaimedBrand] = useState('');
  const [claimedModel, setClaimedModel] = useState('');
  const [preferredCategory, setPreferredCategory] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [allowSensitiveAi, setAllowSensitiveAi] = useState(false);
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [scannerOpen, setScannerOpen] = useState(false);

  const [continuousMode, setContinuousMode] = useState(false);
  const [pipelineStage, setPipelineStage] = useState('');
  const [sessionHistory, setSessionHistory] = useState([]);

  useEffect(() => {
    dispatch(clearScanState());
  }, [dispatch]);

  const runFullBarcodePipeline = useCallback(
    async (rawCode, rawFormat = '', { forceRescan = false, filesOverride = null, preferredCategoryOverride = null, ocrOverride = null, capturedFrame = null } = {}) => {
      const cleaned = String(rawCode || '').trim();
      if (!cleaned) {
        toast.error('Upload/scan a barcode or enter a barcode identifier first.');
        return;
      }

      const effCategory = preferredCategoryOverride !== null ? preferredCategoryOverride : preferredCategory;
      let effOcr = ocrOverride !== null ? ocrOverride : ocrText;
      const upperFmt = String(rawFormat || formatHint || '').toUpperCase();
      if (
        ['UPC_A', 'UPC_E', 'EAN_13', 'EAN_8', 'GTIN_14', 'ISBN_10', 'CODE_128', 'CODE_93', 'CODE_39', 'ITF', 'DATA_MATRIX', 'PDF_417', 'CODABAR', 'AZTEC'].includes(upperFmt)
      ) {
        setFormatHint(upperFmt);
      }

      setPipelineStage('Searching Worldwide Registries & Classifying...');
      let retrievedBrand = claimedBrand.trim();
      let retrievedModel = claimedModel.trim();
      let retrievedDetails = null;

      const lookupAction = await dispatch(
        lookupProductByCode({
          code: cleaned,
          formatHint: upperFmt,
          claimedBrand: retrievedBrand,
          claimedModel: retrievedModel,
          ocrText: effOcr,
          preferredCategory: effCategory,
          kind: 'barcode',
        })
      );

      if (lookupProductByCode.fulfilled.match(lookupAction)) {
        retrievedDetails = lookupAction.payload?.productDetails || null;
        if (retrievedDetails?.found) {
          if (!retrievedBrand && retrievedDetails.brandName && retrievedDetails.brandName !== 'Not available from source') {
            retrievedBrand = retrievedDetails.brandName;
            setClaimedBrand(retrievedDetails.brandName);
          }
          if (!retrievedModel && retrievedDetails.modelNumber && retrievedDetails.modelNumber !== 'Not available from source') {
            retrievedModel = retrievedDetails.modelNumber;
            setClaimedModel(retrievedDetails.modelNumber);
          }
        }
      }

      // Automatic local client-side OCR on live camera frame when code is not found or is short/ambiguous (e.g., EAN-8 bill or Code 128 label)
      const isAmbiguousFormat = /EAN_8|CODE_128|CODE_93|CODE_39|ITF|PDF_417|DATA_MATRIX/.test(upperFmt) || cleaned.length <= 8;
      if (capturedFrame && !effOcr.trim() && (!retrievedDetails?.found || isAmbiguousFormat)) {
        setPipelineStage('Running local OCR on live camera frame to extract context/bill/label text...');
        const ocrRes = await extractTextWithOcr(capturedFrame, { lang: 'eng' });
        if (ocrRes.ok && ocrRes.text) {
          effOcr = ocrRes.text;
          setOcrText(ocrRes.text);
          toast.success('Local OCR extracted printed label/bill context from camera frame.');
        }
      }

      setPipelineStage('Analyzing Available Evidence & Generating Report...');
      const activeFiles = filesOverride || evidenceFiles;
      let scanAction;
      if (activeFiles.length > 0) {
        const fd = new FormData();
        fd.append('barcode', cleaned);
        if (upperFmt) fd.append('formatHint', upperFmt);
        if (retrievedBrand) fd.append('claimedBrand', retrievedBrand);
        if (retrievedModel) fd.append('claimedModel', retrievedModel);
        if (effCategory) fd.append('preferredCategory', effCategory);
        if (effOcr.trim()) fd.append('ocrText', effOcr.trim());
        fd.append('externalAiConsent', String(allowSensitiveAi));
        if (continuousMode && !forceRescan) fd.append('skipDuplicateWithinSeconds', '20');
        if (forceRescan) fd.append('forceRescan', 'true');
        fd.append('evidenceCategories', JSON.stringify(activeFiles.map((x) => x.category)));
        activeFiles.forEach((x) => fd.append('evidenceFiles', x.file));
        scanAction = await dispatch(executeScan({ endpoint: '/scans/barcode', payload: fd, isFormData: true }));
      } else {
        scanAction = await dispatch(
          executeScan({
            endpoint: '/scans/barcode',
            payload: {
              barcode: cleaned,
              formatHint: upperFmt || undefined,
              claimedBrand: retrievedBrand || undefined,
              claimedModel: retrievedModel || undefined,
              preferredCategory: effCategory || undefined,
              ocrText: effOcr.trim() || undefined,
              externalAiConsent: allowSensitiveAi ? true : undefined,
              skipDuplicateWithinSeconds: continuousMode && !forceRescan ? 20 : 0,
              forceRescan,
            },
          })
        );
      }

      if (executeScan.fulfilled.match(scanAction)) {
        const pd = scanAction.payload?.result?.productDetails || retrievedDetails;
        setPipelineStage(pd?.found ? 'Analysis Completed — Product Record Found' : 'Analysis Completed — Record unavailable');
        setSessionHistory((prev) => {
          const entry = {
            id: `${cleaned}-${Date.now()}`,
            code: cleaned,
            format: upperFmt || scanAction.payload?.result?.barcodeVerification?.validation?.format || 'BARCODE',
            productName: pd?.productName || 'Not available from source',
            brandName: pd?.brandName || retrievedBrand || 'Unlisted',
            imageUrl: pd?.imageUrl || null,
            found: Boolean(pd?.found),
            matchedProvider: pd?.matchedProvider || null,
            deduplicated: Boolean(scanAction.payload?.deduplicated),
            scannedAt: new Date().toLocaleTimeString(),
          };
          return [entry, ...prev.slice(0, 14)];
        });
        return {
          ok: true,
          status: scanAction.payload?.deduplicated ? '200 OK (Deduplicated)' : '200 OK (Barcode analyzed)',
        };
      }
      setPipelineStage('Analysis failed');
      return { ok: false, status: scanAction.payload || 'Barcode scan error' };
    },
    [allowSensitiveAi, claimedBrand, claimedModel, continuousMode, dispatch, evidenceFiles, formatHint, ocrText, preferredCategory]
  );

  const handleEvidenceChange = async (nextFiles) => {
    setEvidenceFiles(nextFiles);
    if (nextFiles.length > 0 && !barcode.trim()) {
      const latest = nextFiles[nextFiles.length - 1];
      if (latest?.file) {
        const res = await decodeBarcodeOrQrFromImage(latest.file, { scanMode: 'barcode' });
        if (res.ok) {
          setBarcode(res.text);
          toast.success(`Decoded barcode (${res.format}) — retrieving product details...`);
          runFullBarcodePipeline(res.text, res.format, { filesOverride: nextFiles });
        }
      }
    }
  };

  const handleAnalyze = (e) => {
    e.preventDefault();
    runFullBarcodePipeline(barcode, formatHint, { forceRescan: true });
  };

  const handleScanNext = () => {
    setBarcode('');
    setPipelineStage('Ready for next product');
    setScannerOpen(true);
  };

  const productLink = `/dashboard/product${
    barcode.trim()
      ? `?barcode=${encodeURIComponent(barcode.trim())}${claimedBrand.trim() ? `&brand=${encodeURIComponent(claimedBrand.trim())}` : ''}${
          claimedModel.trim() ? `&model=${encodeURIComponent(claimedModel.trim())}` : ''
        }`
      : ''
  }`;

  const previewProduct = activeResult?.productDetails || lookupResult?.productDetails || null;

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Barcode className="w-6 h-6 text-purple-400" /> Barcode &amp; GTIN Intelligence Scanner
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              Real-time retail barcode scanning with automatic decoding, product catalog retrieval, manufacturer lookup, and continuous scanning.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setContinuousMode((v) => !v)}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                continuousMode ? 'bg-cyan-600/20 border-cyan-500/40 text-cyan-300' : ''
              }`}
              style={{ borderColor: continuousMode ? undefined : 'var(--border-subtle)' }}
            >
              {continuousMode ? 'Continuous Retail Mode: ON' : 'Single Product Mode'}
            </button>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Camera className="w-4 h-4" /> Live Camera Barcode Scan
            </button>
            <Link
              to={productLink}
              className="px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 hover:bg-slate-800/40"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <PackageCheck className="w-4 h-4 text-cyan-400" /> Full Product Verification
            </Link>
          </div>
        </div>

        {(pipelineStage || lookupLoading) && (
          <div className="px-3.5 py-2 rounded-xl border text-xs font-mono flex items-center justify-between" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
            <span className="inline-flex items-center gap-2 text-cyan-400">
              {(loading || lookupLoading) && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Stage: {lookupLoading ? 'Retrieving product information...' : pipelineStage}
            </span>
            {barcode && (
              <button
                type="button"
                onClick={handleScanNext}
                className="px-2.5 py-1 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <ScanLine className="w-3 h-3" /> Scan Next Product
              </button>
            )}
          </div>
        )}

        <ProofPhotoUpload
          title="Upload Barcode Image, Packaging Photo, Utility Bill, or Paste Screenshot (Ctrl+V)"
          subtitle="Automatically decodes EAN/UPC/ISBN/Code128/ITF/Data Matrix/PDF417 & extracts packaging/bill OCR text."
          files={evidenceFiles}
          onChange={handleEvidenceChange}
          allowedCategories={['Barcode', 'Packaging photo', 'Product photo', 'Price tag', 'Supporting document']}
          enableOcr
          ocrText={ocrText}
          onOcrTextChange={setOcrText}
          autoOcrOnCapture
          autoOcrOnUpload
          enableCodeDecode
          autoDecodeOnUpload
          onCodeDecoded={(res) => {
            setBarcode(res.text);
            runFullBarcodePipeline(res.text, res.format);
          }}
        />

        <form onSubmit={handleAnalyze} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Decoded / Manual Barcode Preview</label>
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="e.g. 036000291452, 4006381333931, SN-2026-XYZ"
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Barcode Format Hint (Optional)</label>
              <select
                value={formatHint}
                onChange={(e) => setFormatHint(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              >
                {FORMAT_HINTS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Claimed Brand (Auto-Filled if Found)</label>
              <input
                type="text"
                value={claimedBrand}
                onChange={(e) => setClaimedBrand(e.target.value)}
                placeholder="Sony, Samsung, Nike..."
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Claimed Model / Product Title (Optional)</label>
              <input
                type="text"
                value={claimedModel}
                onChange={(e) => setClaimedModel(e.target.value)}
                placeholder="WH-1000XM5 or SM-A556E"
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
            <input
              type="checkbox"
              checked={allowSensitiveAi}
              onChange={(e) => setAllowSensitiveAi(e.target.checked)}
            />
            <span>Allow sharing sensitive document/bill context with Gemini AI (unchecked keeps bills local-only)</span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Validate Barcode &amp; Lookup Product
          </button>

          {(activeResult?.classification?.uncertain || ocrText.trim()) && (
            <div className="p-3 rounded-xl border text-xs flex flex-wrap items-center gap-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <span className="font-semibold text-cyan-400">Confirm Content Category (Optional):</span>
              {[
                { key: 'retail_product', label: 'Retail Product' },
                { key: 'food_beverage', label: 'Food & Beverages' },
                { key: 'utility_bill_pk', label: 'Utility Bill (Electricity / Gas / Water)' },
                { key: 'book_isbn', label: 'Book / ISBN' },
                { key: 'medicine_healthcare', label: 'Medicine / Healthcare' },
                { key: 'cosmetics_care', label: 'Cosmetics / Care' },
                { key: 'electronics_device', label: 'Electronics / Device' },
                { key: 'shipping_logistics', label: 'Shipping / Tracking' },
                { key: 'serial_internal', label: 'Serial / Internal Reference' },
              ].map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => {
                    setPreferredCategory(cat.key);
                    if (barcode.trim()) {
                      runFullBarcodePipeline(barcode, formatHint, { preferredCategoryOverride: cat.key });
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                    preferredCategory === cat.key ? 'bg-blue-600 text-white border-blue-500' : 'hover:bg-slate-800/40'
                  }`}
                  style={{ borderColor: preferredCategory === cat.key ? undefined : 'var(--border-subtle)' }}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          )}
        </form>

        {error && <div className="p-3 rounded-xl bg-red-500/10 text-red-300 text-xs">{error}</div>}
      </div>

      {/* Live Quick Retrieved Preview Before Full Panel */}
      {previewProduct && !activeResult && (
        <div className="surface-card p-4 text-xs flex items-center gap-3">
          {previewProduct.imageUrl && <img src={previewProduct.imageUrl} alt={previewProduct.productName} className="w-14 h-14 object-contain rounded-lg bg-white p-1" />}
          <div>
            <div className="font-bold text-emerald-400">{previewProduct.statusLabel}</div>
            <div>{previewProduct.productName} — {previewProduct.brandName}</div>
          </div>
        </div>
      )}

      {activeScan && activeResult && <ScanResultPanel scan={activeScan} result={activeResult} />}

      {/* Continuous Retail Session History */}
      {sessionHistory.length > 0 && (
        <div className="surface-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-cyan-400" /> Recently Scanned Products ({sessionHistory.length})
            </h3>
            <button
              type="button"
              onClick={() => setSessionHistory([])}
              className="px-3 py-1 rounded-lg border text-xs text-red-400 inline-flex items-center gap-1 hover:bg-red-500/10 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear Current Session
            </button>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {sessionHistory.map((item) => (
              <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  {item.imageUrl && (
                    <img src={item.imageUrl} alt={item.productName} className="w-10 h-10 object-contain rounded bg-white p-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{item.productName}</div>
                    <div className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {item.format}: {item.code} • {item.brandName} • {item.scannedAt}
                      {item.deduplicated ? ' (Deduped)' : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBarcode(item.code);
                    runFullBarcodePipeline(item.code, item.format, { forceRescan: true });
                  }}
                  className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-slate-800/40 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <RefreshCw className="w-3 h-3" /> Rescan
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <BarcodeQrScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Live Retail Barcode Scanner"
        scanMode="barcode"
        continuousMode={continuousMode}
        onToggleContinuous={() => setContinuousMode((v) => !v)}
        onCapturedPhoto={(file) => {
          setEvidenceFiles((prev) => [
            ...prev.slice(0, 4),
            { id: `${Date.now()}-cap`, file, previewUrl: URL.createObjectURL(file), category: 'Barcode', sizeLabel: `${(file.size / 1024).toFixed(1)} KB` },
          ]);
        }}
        onDetected={(res) => {
          setBarcode(res.text);
          return runFullBarcodePipeline(res.text, res.format, { capturedFrame: res.capturedFile || null });
        }}
      />
    </div>
  );
}
