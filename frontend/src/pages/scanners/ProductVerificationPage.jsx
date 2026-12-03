import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { PackageCheck, Play, Loader2, QrCode, AlertTriangle } from 'lucide-react';
import { executeScan, lookupProductByCode, clearScanState } from '../../redux/slices/scannerSlice';
import ScanResultPanel from '../../components/common/ScanResultPanel';
import ProofPhotoUpload from '../../components/evidence/ProofPhotoUpload';
import BarcodeQrScannerModal from '../../components/evidence/BarcodeQrScannerModal';

const PRODUCT_CATEGORIES = [
  'Electronics',
  'Mobile phones',
  'Shoes',
  'Clothing',
  'Watches',
  'Perfumes',
  'Cosmetics',
  'Accessories',
  'Food & Beverages',
  'Branded consumer products',
];

const EVIDENCE_CATEGORIES = [
  'Product photo',
  'Packaging photo',
  'Brand logo',
  'Authenticity label',
  'Serial number label',
  'Purchase receipt',
  'QR code',
  'Barcode',
];

export default function ProductVerificationPage() {
  const dispatch = useDispatch();
  const [searchParams] = useSearchParams();
  const { loading, activeScan, activeResult, error, lookupLoading, lookupResult } = useSelector((s) => s.scanner);

  const [form, setForm] = useState({
    productName: '',
    brandName: searchParams.get('brand') || '',
    modelNumber: searchParams.get('model') || '',
    productCategory: 'Electronics',
    barcode: searchParams.get('barcode') || '',
    serialNumber: '',
    batchNumber: '',
    qrPayload: '',
    sellerName: '',
    productUrl: '',
    listedPrice: '',
    referencePrice: '',
    currency: 'USD',
    description: '',
  });
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [ocrText, setOcrText] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [stageNote, setStageNote] = useState('');
  const [pendingConflict, setPendingConflict] = useState(null);

  useEffect(() => {
    dispatch(clearScanState());
  }, [dispatch]);

  const applyRetrievedLookup = (payload) => {
    const pd = payload?.productDetails;
    const ids = payload?.extractedIdentifiers;
    const mfr = payload?.manufacturerVerification;
    const nextPatch = {};
    const conflicts = {};

    const consider = (field, retrievedVal) => {
      if (!retrievedVal || retrievedVal === 'Not available from source' || retrievedVal === 'Manufacturer verification unavailable') return;
      if (!String(form[field] || '').trim()) {
        nextPatch[field] = String(retrievedVal);
      } else if (String(form[field]).trim().toLowerCase() !== String(retrievedVal).trim().toLowerCase()) {
        conflicts[field] = String(retrievedVal);
      }
    };

    if (pd?.found) {
      consider('productName', pd.productName);
      consider('brandName', pd.brandName);
      consider('modelNumber', pd.modelNumber);
      consider('sellerName', pd.manufacturerName);
      consider('productUrl', pd.officialWebsite);
      if (pd.pricing?.observedLowest && !form.referencePrice) {
        nextPatch.referencePrice = String(pd.pricing.observedLowest);
      }
      if (pd.description && pd.description !== 'Not available from source' && !form.description.trim()) {
        nextPatch.description = String(pd.description).slice(0, 300);
      }
    } else if (mfr?.officialName) {
      consider('sellerName', mfr.officialName);
    }

    if (ids?.gtin && !form.barcode) nextPatch.barcode = ids.gtin;
    if (ids?.serialNumber) consider('serialNumber', ids.serialNumber);
    if (ids?.batchNumber) consider('batchNumber', ids.batchNumber);
    if (ids?.modelNumber) consider('modelNumber', ids.modelNumber);
    if (ids?.brandHint) consider('brandName', ids.brandHint);

    if (Object.keys(nextPatch).length > 0) {
      setForm((prev) => ({ ...prev, ...nextPatch }));
    }
    if (Object.keys(conflicts).length > 0) {
      setPendingConflict(conflicts);
    } else {
      setPendingConflict(null);
    }
  };

  const triggerCodeLookup = async (code, formatHint = '') => {
    setStageNote('Code Detected — Searching Product Databases & Retrieving Product Photograph...');
    const act = await dispatch(
      lookupProductByCode({
        code,
        formatHint,
        claimedBrand: form.brandName,
        claimedModel: form.modelNumber,
      })
    );
    if (lookupProductByCode.fulfilled.match(act)) {
      applyRetrievedLookup(act.payload);
      const found = act.payload?.productDetails?.found;
      setStageNote(found ? 'Product record retrieved & fields populated.' : 'Code decoded — Product record not found in public catalogs (verify manually or attach photos).');
      if (found) toast.success(`Retrieved: ${act.payload.productDetails.productName}`);
    } else {
      setStageNote('Lookup unavailable — you may review fields or submit for local verification.');
    }
  };

  const handleOcrEntities = (entities) => {
    if (!entities) return;
    setForm((prev) => ({
      ...prev,
      productName: prev.productName || entities.productName || '',
      brandName: prev.brandName || entities.brandName || '',
      modelNumber: prev.modelNumber || entities.modelNumber || '',
      serialNumber: prev.serialNumber || entities.serialNumber || '',
      batchNumber: prev.batchNumber || entities.batchNumber || '',
      barcode: prev.barcode || entities.barcodes?.[0] || '',
      productUrl: prev.productUrl || entities.urls?.[0] || '',
      listedPrice: prev.listedPrice || (entities.priceItems?.[0]?.amount ? String(entities.priceItems[0].amount) : ''),
      currency: entities.priceItems?.[0]?.currency || prev.currency,
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (evidenceFiles.length > 0) {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) fd.append(k, String(v));
      });
      if (ocrText.trim()) fd.append('ocrText', ocrText.trim());
      fd.append('evidenceCategories', JSON.stringify(evidenceFiles.map((x) => x.category)));
      evidenceFiles.forEach((x) => fd.append('evidenceFiles', x.file));
      dispatch(executeScan({ endpoint: '/scans/product', payload: fd, isFormData: true }));
      return;
    }

    dispatch(
      executeScan({
        endpoint: '/scans/product',
        payload: {
          ...form,
          ocrText: ocrText.trim() || undefined,
          listedPrice: form.listedPrice ? Number(form.listedPrice) : null,
          referencePrice: form.referencePrice ? Number(form.referencePrice) : null,
        },
      })
    );
  };

  const pdPreview = lookupResult?.productDetails;

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <PackageCheck className="w-6 h-6 text-cyan-400" /> AI Product Originality Checker
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              Verify products using live camera QR/barcode scanning, automatic product lookup, OCR labels, or photos—product URL is optional.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <QrCode className="w-4 h-4 text-cyan-400" /> Scan QR / Barcode
          </button>
        </div>

        {(stageNote || lookupLoading) && (
          <div className="px-3.5 py-2 rounded-xl border text-xs font-mono text-cyan-300 flex items-center gap-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
            {lookupLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{lookupLoading ? 'Retrieving product database & manufacturer records...' : stageNote}</span>
          </div>
        )}

        {pendingConflict && (
          <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Retrieved catalog data differs from your typed entries ({Object.entries(pendingConflict).map(([k, v]) => `${k}: "${v}"`).join(', ')}). Apply retrieved values?
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setForm((p) => ({ ...p, ...pendingConflict }));
                  setPendingConflict(null);
                }}
                className="px-2.5 py-1 rounded bg-amber-500 text-black font-semibold cursor-pointer"
              >
                Apply Retrieved Values
              </button>
              <button
                type="button"
                onClick={() => setPendingConflict(null)}
                className="px-2.5 py-1 rounded border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                Keep My Entries
              </button>
            </div>
          </div>
        )}

        {pdPreview?.found && (
          <div className="p-3 rounded-xl border flex items-center gap-3 text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
            {pdPreview.imageUrl && (
              <img src={pdPreview.imageUrl} alt={pdPreview.productName} className="w-12 h-12 object-contain rounded bg-white p-0.5 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-bold text-emerald-400">Auto-Retrieved from {pdPreview.matchedProvider}</div>
              <div className="truncate">{pdPreview.productName} ({pdPreview.brandName})</div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Product Category</label>
              <select
                value={form.productCategory}
                onChange={(e) => setForm((p) => ({ ...p, productCategory: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {[
              { name: 'productName', label: 'Product Name', placeholder: 'Samsung Galaxy A55' },
              { name: 'brandName', label: 'Brand Name', placeholder: 'Samsung' },
              { name: 'modelNumber', label: 'Model Number', placeholder: 'SM-A556E' },
              { name: 'barcode', label: 'Barcode / GTIN / UPC / EAN', placeholder: '8806095512345' },
              { name: 'serialNumber', label: 'Serial Number (Optional)', placeholder: 'R58X...' },
              { name: 'batchNumber', label: 'Batch Number (Optional)', placeholder: 'LOT-2026-A' },
              { name: 'qrPayload', label: 'QR Verification Content (Optional)', placeholder: 'Decoded QR URL or auth code' },
              { name: 'sellerName', label: 'Seller / Manufacturer Name', placeholder: 'Official Distributor' },
              { name: 'productUrl', label: 'Product Listing URL (Optional)', placeholder: 'https://...' },
              { name: 'listedPrice', label: 'Listed / Purchase Price', type: 'number', placeholder: '350' },
              { name: 'referencePrice', label: 'Official Reference Price', type: 'number', placeholder: '450' },
            ].map((f) => (
              <div key={f.name}>
                <label className="block text-xs font-medium mb-1">{f.label}</label>
                <input
                  type={f.type || 'text'}
                  value={form[f.name]}
                  onChange={(e) => setForm((p) => ({ ...p, [f.name]: e.target.value }))}
                  placeholder={f.placeholder}
                  className="w-full px-3 py-2 rounded-xl border text-sm"
                  style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
            ))}

            <div>
              <label className="block text-xs font-medium mb-1">Currency</label>
              <select
                value={form.currency}
                onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              >
                {['USD', 'PKR', 'EUR', 'GBP'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Listing Description / Packaging Notes</label>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Paste listing claims, warranty notes, hologram observations..."
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
          </div>

          <ProofPhotoUpload
            title="Product Photographic & Label Evidence (Optional)"
            subtitle="Upload or capture front/back product photos, packaging, logo, authenticity sticker, serial label, or receipt."
            files={evidenceFiles}
            onChange={setEvidenceFiles}
            allowedCategories={EVIDENCE_CATEGORIES}
            enableOcr
            ocrText={ocrText}
            onOcrTextChange={setOcrText}
            onEntitiesExtracted={handleOcrEntities}
            autoOcrOnCapture
            autoOcrOnUpload
            enableCodeDecode
            autoDecodeOnUpload
            onCodeDecoded={(res) => {
              const hasGs1Structure = /[\u001d]|^\](d2|C1|Q3|e0)|^\((?:00|01|02)\)/.test(res.text);
              const isBc =
                /^\d{8,14}$|^\d{9}[\dX]$/i.test(res.text.replace(/[-\s]/g, '')) ||
                hasGs1Structure ||
                /EAN|UPC|CODE_128|CODE_39|ITF|DATA_MATRIX|PDF_417|CODABAR|AZTEC/i.test(res.format);
              if (isBc) setForm((p) => ({ ...p, barcode: res.text }));
              else setForm((p) => ({ ...p, qrPayload: res.text }));
              triggerCodeLookup(res.text, res.format);
              dispatch(
                executeScan({
                  endpoint: '/scans/product',
                  payload: { ...form, ...(isBc ? { barcode: res.text } : { qrPayload: res.text }), ocrText: ocrText.trim() || undefined },
                })
              );
            }}
          />

          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Verify Product Risk
          </button>
        </form>

        {error && <div className="p-3 rounded-xl bg-red-500/10 text-red-300 text-xs">{error}</div>}
      </div>

      {activeResult?.rawDetails?.verdict && (
        <div className="surface-card p-5 flex items-center justify-between">
          <span className="text-sm font-semibold">Product Verification Verdict:</span>
          <span className="text-sm font-bold px-3 py-1 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
            {activeResult.rawDetails.verdict}
          </span>
        </div>
      )}

      {activeScan && activeResult && <ScanResultPanel scan={activeScan} result={activeResult} />}

      <BarcodeQrScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Scan Product QR Code or Barcode"
        onCapturedPhoto={(file) => {
          setEvidenceFiles((prev) => [
            ...prev.slice(0, 4),
            { id: `${Date.now()}-cap`, file, previewUrl: URL.createObjectURL(file), category: 'Product photo', sizeLabel: `${(file.size / 1024).toFixed(1)} KB` },
          ]);
        }}
        onDetected={async (res) => {
          const hasGs1Structure = /[\u001d]|^\](d2|C1|Q3|e0)|^\((?:00|01|02)\)/.test(res.text);
          const isBc =
            /^\d{8,14}$|^\d{9}[\dX]$/i.test(res.text.replace(/[-\s]/g, '')) ||
            hasGs1Structure ||
            /EAN|UPC|CODE_128|CODE_39|ITF|DATA_MATRIX|PDF_417|CODABAR|AZTEC/i.test(res.format);
          const nextForm = isBc ? { ...form, barcode: res.text } : { ...form, qrPayload: res.text };
          setForm(nextForm);
          await triggerCodeLookup(res.text, res.format);
          const act = await dispatch(
            executeScan({
              endpoint: '/scans/product',
              payload: {
                ...nextForm,
                ocrText: ocrText.trim() || undefined,
                listedPrice: nextForm.listedPrice ? Number(nextForm.listedPrice) : null,
                referencePrice: nextForm.referencePrice ? Number(nextForm.referencePrice) : null,
              },
            })
          );
          return { ok: executeScan.fulfilled.match(act), status: executeScan.fulfilled.match(act) ? '200 OK (Product verified)' : (act.payload || 'Product scan error') };
        }}
      />
    </div>
  );
}
