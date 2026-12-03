import React, { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { QrCode, Camera, Loader2, Play } from 'lucide-react';
import { executeScan, lookupProductByCode, clearScanState } from '../../redux/slices/scannerSlice';
import ScanResultPanel from '../../components/common/ScanResultPanel';
import ProofPhotoUpload from '../../components/evidence/ProofPhotoUpload';
import BarcodeQrScannerModal from '../../components/evidence/BarcodeQrScannerModal';
import { decodeBarcodeOrQrFromImage } from '../../utils/codeDecoder';

export default function QrScannerPage() {
  const dispatch = useDispatch();
  const { loading, activeScan, activeResult, error } = useSelector((s) => s.scanner);

  const [decodedPayload, setDecodedPayload] = useState('');
  const [claimedBrand, setClaimedBrand] = useState('');
  const [claimedProductId, setClaimedProductId] = useState('');
  const [productContext, setProductContext] = useState(false);
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [stageNote, setStageNote] = useState('');

  useEffect(() => {
    dispatch(clearScanState());
  }, [dispatch]);

  const runQrAnalysis = useCallback(
    async (payloadStr, filesOverride = null) => {
      const cleaned = String(payloadStr || '').trim();
      if (!cleaned) {
        toast.error('Upload/scan a QR code or paste decoded QR content first.');
        return;
      }

      setStageNote('Code detected — Inspecting QR content & product identifiers...');
      let autoBrand = claimedBrand.trim();
      let autoProdId = claimedProductId.trim();
      let autoProdCtx = productContext;

      const lookupAct = await dispatch(
        lookupProductByCode({ code: cleaned, claimedBrand: autoBrand, claimedModel: autoProdId, kind: 'qr' })
      );
      if (lookupProductByCode.fulfilled.match(lookupAct)) {
        const ids = lookupAct.payload?.extractedIdentifiers || {};
        if (ids.gtin || ids.gs1DigitalLink || ids.serialNumber) {
          autoProdCtx = true;
          setProductContext(true);
        }
        if (!autoBrand && (ids.brandHint || lookupAct.payload?.productDetails?.brandName)) {
          const b = ids.brandHint || lookupAct.payload.productDetails.brandName;
          if (b && b !== 'Not available from source') {
            autoBrand = b;
            setClaimedBrand(b);
          }
        }
        if (!autoProdId && (ids.serialNumber || ids.gtin)) {
          autoProdId = ids.serialNumber || ids.gtin;
          setClaimedProductId(autoProdId);
        }
      }

      setStageNote('Analyzing QR safety & domain/manufacturer evidence...');
      const activeFiles = filesOverride || evidenceFiles;
      let scanAct;
      if (activeFiles.length > 0) {
        const fd = new FormData();
        fd.append('decodedPayload', cleaned);
        if (autoBrand) fd.append('claimedBrand', autoBrand);
        if (autoProdId) fd.append('claimedProductId', autoProdId);
        fd.append('productContext', String(autoProdCtx));
        fd.append('evidenceCategories', JSON.stringify(activeFiles.map((x) => x.category)));
        activeFiles.forEach((x) => fd.append('evidenceFiles', x.file));
        scanAct = await dispatch(executeScan({ endpoint: '/scans/qr', payload: fd, isFormData: true }));
      } else {
        scanAct = await dispatch(
          executeScan({
            endpoint: '/scans/qr',
            payload: {
              decodedPayload: cleaned,
              claimedBrand: autoBrand || undefined,
              claimedProductId: autoProdId || undefined,
              productContext: autoProdCtx,
            },
          })
        );
      }
      setStageNote('Analysis completed (QR links are never opened automatically).');
      return {
        ok: executeScan.fulfilled.match(scanAct),
        status: executeScan.fulfilled.match(scanAct) ? '200 OK (QR analyzed)' : (scanAct.payload || 'QR scan error'),
      };
    },
    [claimedBrand, claimedProductId, dispatch, evidenceFiles, productContext]
  );

  const handleEvidenceChange = async (nextFiles) => {
    setEvidenceFiles(nextFiles);
    if (nextFiles.length > 0 && !decodedPayload.trim()) {
      const latest = nextFiles[nextFiles.length - 1];
      if (latest?.file) {
        const res = await decodeBarcodeOrQrFromImage(latest.file);
        if (res.ok) {
          setDecodedPayload(res.text);
          toast.success(`Decoded QR (${res.format}) — running safety analysis...`);
          runQrAnalysis(res.text, nextFiles);
        }
      }
    }
  };

  const handleAnalyze = (e) => {
    e.preventDefault();
    runQrAnalysis(decodedPayload);
  };

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <QrCode className="w-6 h-6 text-cyan-400" /> QR Code Security &amp; Product Verifier
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              Automatic real-time QR &amp; GS1 Digital Link decoding from camera, uploads, or clipboard screenshots. Destinations are never opened automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="px-4 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 hover:bg-slate-800/40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Camera className="w-4 h-4 text-purple-400" /> Live Camera QR Scan
          </button>
        </div>

        {stageNote && (
          <div className="px-3.5 py-2 rounded-xl border text-xs font-mono text-cyan-300 flex items-center gap-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{stageNote}</span>
          </div>
        )}

        <ProofPhotoUpload
          title="Upload QR Image, Photograph, or Paste Screenshot (Ctrl+V)"
          subtitle="Automatically decodes QR content, runs safety/manufacturer checks, and attaches supporting packaging photos."
          files={evidenceFiles}
          onChange={handleEvidenceChange}
          allowedCategories={['QR code', 'Packaging photo', 'Product photo', 'Authenticity label']}
          enableOcr={false}
          enableCodeDecode
          autoDecodeOnUpload
          onCodeDecoded={(res) => {
            setDecodedPayload(res.text);
            runQrAnalysis(res.text);
          }}
        />

        <form onSubmit={handleAnalyze} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Decoded QR Destination / Content Preview (Never Auto-Opened)</label>
            <input
              type="text"
              value={decodedPayload}
              onChange={(e) => setDecodedPayload(e.target.value)}
              placeholder="Decoded QR URL, GS1 Digital Link, payment URI, product identifier, or plain text..."
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Claimed Brand / Manufacturer (Optional)</label>
              <input
                type="text"
                value={claimedBrand}
                onChange={(e) => setClaimedBrand(e.target.value)}
                placeholder="Nike, Samsung, Apple..."
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Product ID / Serial for Clone Check (Optional)</label>
              <input
                type="text"
                value={claimedProductId}
                onChange={(e) => setClaimedProductId(e.target.value)}
                placeholder="Serial or model ID"
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={productContext} onChange={(e) => setProductContext(e.target.checked)} />
            <span>Evaluate as a physical product authentication QR (checks official domain match &amp; token reuse)</span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Analyze QR Safety
          </button>
        </form>
        {error && <div className="p-3 rounded-xl bg-red-500/10 text-red-300 text-xs">{error}</div>}
      </div>

      {activeScan && activeResult && <ScanResultPanel scan={activeScan} result={activeResult} />}

      <BarcodeQrScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Scan QR Code with Camera"
        onCapturedPhoto={(file) => {
          setEvidenceFiles((prev) => [
            ...prev.slice(0, 4),
            { id: `${Date.now()}-cap`, file, previewUrl: URL.createObjectURL(file), category: 'QR code', sizeLabel: `${(file.size / 1024).toFixed(1)} KB` },
          ]);
        }}
        onDetected={(res) => {
          setDecodedPayload(res.text);
          return runQrAnalysis(res.text);
        }}
      />
    </div>
  );
}
