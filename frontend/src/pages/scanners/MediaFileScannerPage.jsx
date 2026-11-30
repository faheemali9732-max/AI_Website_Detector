import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { Upload, Loader2, Play, ShieldAlert } from 'lucide-react';
import { executeScan, clearScanState } from '../../redux/slices/scannerSlice';
import ScanResultPanel from '../../components/common/ScanResultPanel';
import ProofPhotoUpload from '../../components/evidence/ProofPhotoUpload';

const MODE_CONFIG = {
  file: {
    title: 'File Security Scanner',
    subtitle: 'Quarantined file upload (never executed, deleted immediately after analysis). Verifies SHA-256 hash, magic-byte headers, and optional external malware reputation.',
    endpoint: '/scans/file',
    fieldName: 'file',
    accept: '*/*',
  },
  image: {
    title: 'AI Image Verification',
    subtitle: 'Upload suspicious image and optional reference photos to compare perceptual hashes (pHash/dHash), EXIF metadata, and ELA manipulation cues.',
    endpoint: '/scans/image',
    fieldName: 'image',
    accept: 'image/png,image/jpeg,image/webp,image/gif',
  },
  deepfake: {
    title: 'AI Deepfake & Synthetic Media Analysis',
    subtitle: 'Inspect media metadata and high-frequency texture variance indicators. Returns inconclusive/unavailable if validated models are absent—never claims metadata alone proves deepfakes.',
    endpoint: '/scans/deepfake',
    fieldName: 'media',
    accept: 'image/png,image/jpeg,image/webp,video/mp4,video/webm',
  },
  document: {
    title: 'AI Document, Receipt & Invoice Verification',
    subtitle: 'Upload PDFs, receipts, invoices, or offer-letter screenshots, extract text via OCR, and detect suspicious payment instructions.',
    endpoint: '/scans/document',
    fieldName: 'document',
    accept: '.pdf,image/png,image/jpeg,image/webp,text/plain',
  },
};

export default function MediaFileScannerPage({ mode = 'file' }) {
  const cfg = MODE_CONFIG[mode] || MODE_CONFIG.file;
  const dispatch = useDispatch();
  const { loading, activeScan, activeResult, error } = useSelector((s) => s.scanner);

  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [externalConsent, setExternalConsent] = useState(false);
  const [docText, setDocText] = useState('');
  const [claimedCompany, setClaimedCompany] = useState('');
  const [invoiceAmount, setInvoiceAmount] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [ocrText, setOcrText] = useState('');

  useEffect(() => {
    dispatch(clearScanState());
    setSelectedFile(null);
    setPreviewUrl(null);
    setExternalConsent(false);
    setEvidenceFiles([]);
    setOcrText('');
  }, [mode, dispatch]);

  const handleFileChange = (file) => {
    setSelectedFile(file || null);
    if (file && file.type.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (mode === 'image' && evidenceFiles.length > 0) {
      const fd = new FormData();
      fd.append('evidenceCategories', JSON.stringify(evidenceFiles.map((x) => x.category)));
      evidenceFiles.forEach((x) => fd.append('evidenceFiles', x.file));
      if (ocrText.trim()) fd.append('ocrText', ocrText.trim());
      dispatch(executeScan({ endpoint: cfg.endpoint, payload: fd, isFormData: true }));
      return;
    }

    if (mode !== 'document' && !selectedFile) {
      toast.error('Please select a file to upload.');
      return;
    }

    const fd = new FormData();
    if (selectedFile) fd.append(cfg.fieldName, selectedFile);
    if (mode === 'file') fd.append('externalLookupConsent', String(externalConsent));
    if (mode === 'document') {
      fd.append('documentText', docText);
      fd.append('claimedCompany', claimedCompany);
      if (invoiceAmount) fd.append('invoiceAmount', invoiceAmount);
      if (ocrText.trim()) fd.append('ocrText', ocrText.trim());
      fd.append('evidenceCategories', JSON.stringify(evidenceFiles.map((x) => x.category)));
      evidenceFiles.forEach((x) => fd.append('evidenceFiles', x.file));
    }

    dispatch(executeScan({ endpoint: cfg.endpoint, payload: fd, isFormData: true }));
  };

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-5">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-cyan-400" /> {cfg.title}
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {cfg.subtitle}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'image' ? (
            <ProofPhotoUpload
              title="Upload Suspicious Image & Optional Reference Photos"
              subtitle="Upload 1 image for EXIF/ELA forensics or 2+ images for perceptual-hash similarity comparison."
              files={evidenceFiles}
              onChange={setEvidenceFiles}
              allowedCategories={['Product photo', 'Brand logo', 'Advertisement screenshot', 'Supporting document']}
              acceptExtraMime={['image/gif']}
              enableOcr={false}
            />
          ) : (
            <label
              className="flex flex-col items-center justify-center p-8 rounded-2xl border-2 border-dashed cursor-pointer hover:border-cyan-500/60 transition"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            >
              <Upload className="w-8 h-8 text-cyan-400 mb-2" />
              <span className="text-sm font-semibold">
                {selectedFile ? `${selectedFile.name} (${(selectedFile.size / 1024).toFixed(1)} KB)` : 'Click or drop file for quarantined inspection'}
              </span>
              <span className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                Max 10–20 MB • Stored outside public web root and deleted after scan
              </span>
              <input type="file" accept={cfg.accept} onChange={(e) => handleFileChange(e.target.files?.[0])} className="hidden" />
            </label>
          )}

          {previewUrl && (
            <div className="p-3 rounded-xl border inline-block" style={{ borderColor: 'var(--border-subtle)' }}>
              <img src={previewUrl} alt="Upload preview" className="max-h-48 rounded-lg" />
            </div>
          )}

          {mode === 'file' && (
            <label className="flex items-start gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={externalConsent} onChange={(e) => setExternalConsent(e.target.checked)} className="mt-0.5" />
              <span style={{ color: 'var(--text-secondary)' }}>
                Explicit Consent: Allow sending only the file&apos;s SHA-256 hash to configured external malware intelligence (VirusTotal). Raw private files are never uploaded externally.
              </span>
            </label>
          )}

          {mode === 'document' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Claimed Company / Issuer Name</label>
                  <input
                    type="text"
                    value={claimedCompany}
                    onChange={(e) => setClaimedCompany(e.target.value)}
                    placeholder="Acme Logistics Ltd."
                    className="w-full px-3 py-2 rounded-xl border text-sm"
                    style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Invoice / Receipt Amount (Optional)</label>
                  <input
                    type="text"
                    value={invoiceAmount}
                    onChange={(e) => setInvoiceAmount(e.target.value)}
                    placeholder="PKR 45,000 or $250"
                    className="w-full px-3 py-2 rounded-xl border text-sm"
                    style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Document / Invoice Text Excerpt</label>
                <textarea
                  rows={3}
                  value={docText}
                  onChange={(e) => setDocText(e.target.value)}
                  placeholder="Paste invoice payment instructions or text..."
                  className="w-full p-3 rounded-xl border text-sm"
                  style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                />
              </div>
              <ProofPhotoUpload
                title="Receipt / Invoice / Offer Letter Photo Upload & OCR"
                files={evidenceFiles}
                onChange={setEvidenceFiles}
                allowedCategories={['Purchase receipt', 'Supporting document', 'Advertisement screenshot']}
                acceptExtraMime={['application/pdf', 'text/plain']}
                enableOcr
                ocrText={ocrText}
                onOcrTextChange={setOcrText}
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {loading ? 'Inspecting...' : 'Start Inspection'}
          </button>
        </form>

        {error && <div className="p-3 rounded-xl bg-red-500/10 text-red-300 text-xs">{error}</div>}
      </div>

      {activeScan && activeResult && <ScanResultPanel scan={activeScan} result={activeResult} />}
    </div>
  );
}
