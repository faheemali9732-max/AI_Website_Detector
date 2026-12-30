import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Loader2, Play, Shield, QrCode } from 'lucide-react';
import { executeScan, clearScanState } from '../../redux/slices/scannerSlice';
import ScanResultPanel from '../../components/common/ScanResultPanel';
import ProofPhotoUpload from '../../components/evidence/ProofPhotoUpload';
import BarcodeQrScannerModal from '../../components/evidence/BarcodeQrScannerModal';

const SCANNER_CONFIGS = {
  website: {
    title: 'AI Website Detection Engine',
    subtitle: 'Analyze websites for phishing, fake online store indicators, technology stack, SSL validity, RDAP domain age, security headers, homographs, and ML threat probability.',
    endpoint: '/scans/website',
    fields: [
      { name: 'url', label: 'Website URL *', type: 'text', required: true, placeholder: 'https://example.com' },
      { name: 'storeName', label: 'Store / Brand Name (Optional — Store Audit)', type: 'text', placeholder: 'Example Mart (optional)' },
      { name: 'discountClaimPercent', label: 'Advertised Discount % (Optional — Fake Store Check)', type: 'number', placeholder: '85' },
      { name: 'paymentMethodsText', label: 'Accepted / Requested Payment Methods (Optional)', type: 'text', placeholder: 'Credit Card, COD, or Advance Wallet/Crypto' },
      { name: 'returnPolicyText', label: 'Return / Refund Policy Excerpt (Optional)', type: 'textarea', placeholder: 'Paste store refund policy if evaluating an e-commerce site...' },
    ],
  },
  link: {
    title: 'Advanced Spam & Link Detector',
    subtitle: 'Expand shortened URLs, trace redirect chains, inspect query parameters, or scan up to 15 links in bulk.',
    endpoint: '/scans/link',
    fields: [
      { name: 'url', label: 'Single URL (or leave empty for bulk below)', type: 'text', placeholder: 'https://bit.ly/example' },
      { name: 'bulkUrls', label: 'Bulk URLs (one per line, max 15)', type: 'textarea', placeholder: 'https://site1.com\nhttp://site2.tk/login' },
    ],
  },
  domain: {
    title: 'Domain & IP Intelligence',
    subtitle: 'Passive DNS, SSL/TLS certificate chain, RDAP registration age, security headers, and public IP reputation.',
    endpoint: '/scans/domain',
    fields: [{ name: 'domain', label: 'Domain, Website URL, or Public IP', type: 'text', required: true, placeholder: 'example.com' }],
  },
  brand: {
    title: 'Brand & Website Clone Protection',
    subtitle: 'Compare official brand domains against suspect domains and inspect website screenshots or logos for visual clone similarity.',
    endpoint: '/scans/brand',
    evidenceTitle: 'Upload Website / Logo Screenshots for Visual Clone Check (1 image compares vs Brand Reference; 2 compares Suspect vs Reference)',
    evidenceCategories: ['Website screenshot', 'Brand logo / header', 'QR code image'],
    supportsCodeScanner: true,
    codeTargetField: 'qrPayload',
    fields: [
      { name: 'brandName', label: 'Official Brand Name', type: 'text', placeholder: 'PayPal, Google, Microsoft, JazzCash, HBL' },
      { name: 'targetDomainOrUrl', label: 'Suspect Website or Domain (Optional)', type: 'text', placeholder: 'https://paypa1-support.tk' },
      { name: 'captureTargetScreenshot', label: 'Attempt Safe Headless Screenshot Capture of Suspect URL (Public URLs only)', type: 'checkbox', defaultValue: false },
      { name: 'qrPayload', label: 'Brand Verification QR URL (Optional)', type: 'text', placeholder: 'Decoded QR URL' },
    ],
  },
  screenshot: {
    title: 'Website Screenshot Analysis',
    subtitle: 'Analyze uploaded website screenshots (login pages, fake stores, payment requests, visual clones) using OCR, CV layout similarity, and image forensics.',
    endpoint: '/scans/screenshot',
    evidenceTitle: 'Upload Screenshot (1 image compares vs Brand Fixtures; 2 images compare Suspect vs Official Reference)',
    evidenceCategories: ['Website screenshot', 'Checkout page', 'Brand logo / header', 'QR code image'],
    fields: [
      {
        name: 'screenshotContext',
        label: 'Screenshot Category',
        type: 'select',
        options: ['suspicious_login', 'brand_impersonation', 'fake_storefront', 'fraudulent_message', 'payment_request', 'fake_ad'],
        defaultValue: 'suspicious_login',
      },
      { name: 'claimedBrand', label: 'Claimed Brand (Optional — for Visual Clone Similarity Check)', type: 'text', placeholder: 'PayPal, Google, Microsoft, JazzCash, Easypaisa, HBL' },
      { name: 'url', label: 'Website URL (Optional — checks domain mismatch vs visual layout)', type: 'text', placeholder: 'https://example.com (optional when screenshot uploaded)' },
    ],
  },
  email: {
    title: 'Email Phishing Scanner',
    subtitle: 'Analyze sender domain spoofing, reply-to mismatches, phishing links, uploaded email screenshots (OCR), .eml files, and SPF/DKIM/DMARC headers.',
    endpoint: '/scans/email',
    evidenceTitle: 'Email Screenshot or .EML File Upload (Optional)',
    evidenceCategories: ['Email / message capture', 'Supporting evidence'],
    acceptExtraMime: ['message/rfc822', 'text/plain'],
    fields: [
      { name: 'senderEmail', label: 'Sender Email Address', type: 'email', placeholder: 'alert@example-support.tk' },
      { name: 'replyToEmail', label: 'Reply-To Email (Optional)', type: 'email', placeholder: 'attacker@gmail.com' },
      { name: 'subject', label: 'Email Subject', type: 'text', placeholder: 'URGENT: Verify your account within 24 hours' },
      { name: 'body', label: 'Email Body Text', type: 'textarea', placeholder: 'Paste email text, or upload an email screenshot / .eml file below...' },
      { name: 'rawHeaders', label: 'Authentication-Results Header (Optional)', type: 'textarea', placeholder: 'spf=fail dkim=fail dmarc=fail' },
    ],
  },
  message: {
    title: 'SMS, WhatsApp & Chat Phishing Scanner',
    subtitle: 'Analyze suspicious messages or chat transcripts (including manipulation, secrecy, or urgency pressure) in English, Urdu, or Roman Urdu—answers always shown in English.',
    endpoint: '/scans/message',
    evidenceTitle: 'Message Screenshot Upload (Optional, Supports EN/UR OCR)',
    evidenceCategories: ['Email / message capture', 'Supporting evidence'],
    fields: [
      { name: 'channel', label: 'Channel', type: 'select', options: ['whatsapp', 'sms', 'chat'], defaultValue: 'whatsapp' },
      { name: 'senderNumber', label: 'Sender ID / Label (Optional)', type: 'text', placeholder: 'JazzCash Alert or +923001234567' },
      { name: 'messageText', label: 'Suspicious Message or Chat Excerpt', type: 'textarea', placeholder: 'Paste SMS/WhatsApp message or suspicious chat transcript (English, Urdu, or Roman Urdu)...' },
    ],
  },
  payment: {
    title: 'Website Payment & Checkout Safety',
    subtitle: 'Verify website checkout URLs, payment QR codes, or transfer instructions before sending funds (never enter card numbers, CVV, or PINs).',
    endpoint: '/scans/payment',
    evidenceTitle: 'Checkout Page Screenshot or Payment QR (Optional)',
    evidenceCategories: ['Checkout page', 'QR code image', 'Website screenshot'],
    supportsCodeScanner: true,
    codeTargetField: 'qrPayload',
    fields: [
      { name: 'paymentUrl', label: 'Checkout / Payment Website URL (Optional)', type: 'text', placeholder: 'https://checkout-example.com/pay' },
      { name: 'qrPayload', label: 'Decoded Payment QR Content (Optional)', type: 'text', placeholder: 'upi://... or payment URL' },
      { name: 'instructionText', label: 'Checkout / Payment Request Instructions', type: 'textarea', placeholder: 'Paste checkout instructions (e.g., advance personal wallet transfer or OTP prompt)...' },
    ],
  },
};

export default function ConfigScannerPage({ scannerKey }) {
  const cfg = SCANNER_CONFIGS[scannerKey];
  const dispatch = useDispatch();
  const { loading, activeScan, activeResult, bulkResults, error } = useSelector((s) => s.scanner);

  const [values, setValues] = useState({});
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [ocrText, setOcrText] = useState('');
  const [codeScannerOpen, setCodeScannerOpen] = useState(false);

  useEffect(() => {
    dispatch(clearScanState());
    const defaults = {};
    (cfg?.fields || []).forEach((f) => {
      defaults[f.name] = f.defaultValue !== undefined ? f.defaultValue : '';
    });
    setValues(defaults);
    setEvidenceFiles([]);
    setOcrText('');
  }, [scannerKey, cfg, dispatch]);

  if (!cfg) return <div className="surface-card p-6">Scanner configuration not found.</div>;

  const handleSubmit = (e) => {
    e.preventDefault();
    const payload = { ...values };

    if (scannerKey === 'link' && values.bulkUrls?.trim()) {
      payload.urls = values.bulkUrls
        .split(/\r?\n/)
        .map((u) => u.trim())
        .filter(Boolean);
      delete payload.bulkUrls;
    }

    if (values.discountClaimPercent !== undefined && values.discountClaimPercent !== '') {
      payload.discountClaimPercent = Number(values.discountClaimPercent);
    } else {
      delete payload.discountClaimPercent;
    }

    if (evidenceFiles.length > 0) {
      const fd = new FormData();
      Object.entries(payload).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) {
          fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
        }
      });
      if (ocrText.trim()) fd.append('ocrText', ocrText.trim());
      fd.append('evidenceCategories', JSON.stringify(evidenceFiles.map((x) => x.category)));
      evidenceFiles.forEach((x) => fd.append('evidenceFiles', x.file));
      dispatch(executeScan({ endpoint: cfg.endpoint, payload: fd, isFormData: true }));
      return;
    }

    if (ocrText.trim()) payload.ocrText = ocrText.trim();
    dispatch(executeScan({ endpoint: cfg.endpoint, payload }));
  };

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Shield className="w-6 h-6 text-cyan-400" />
              {cfg.title}
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              {cfg.subtitle}
            </p>
          </div>
          {cfg.supportsCodeScanner && (
            <button
              type="button"
              onClick={() => setCodeScannerOpen(true)}
              className="px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <QrCode className="w-4 h-4 text-cyan-400" /> Scan QR Code
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {cfg.fields.map((field) => (
            <div key={field.name}>
              {field.type === 'checkbox' ? (
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(values[field.name])}
                    onChange={(e) => setValues((p) => ({ ...p, [field.name]: e.target.checked }))}
                  />
                  <span>{field.label}</span>
                </label>
              ) : (
                <>
                  <label className="block text-xs font-medium mb-1">{field.label}</label>
                  {field.type === 'textarea' ? (
                    <textarea
                      rows={4}
                      required={field.required}
                      value={values[field.name] || ''}
                      onChange={(e) => setValues((p) => ({ ...p, [field.name]: e.target.value }))}
                      placeholder={field.placeholder}
                      className="w-full p-3 rounded-xl border text-sm"
                      style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                    />
                  ) : field.type === 'select' ? (
                    <select
                      value={values[field.name] || field.defaultValue}
                      onChange={(e) => setValues((p) => ({ ...p, [field.name]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border text-sm"
                      style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                    >
                      {field.options.map((o) => (
                        <option key={o} value={o}>
                          {o.replace(/_/g, ' ').toUpperCase()}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type || 'text'}
                      required={field.required}
                      value={values[field.name] || ''}
                      onChange={(e) => setValues((p) => ({ ...p, [field.name]: e.target.value }))}
                      placeholder={field.placeholder}
                      className="w-full px-3.5 py-2.5 rounded-xl border text-sm"
                      style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
                    />
                  )}
                </>
              )}
            </div>
          ))}

          {cfg.evidenceCategories && (
            <ProofPhotoUpload
              title={cfg.evidenceTitle || 'Proof Photo & Screenshot Evidence (Optional)'}
              files={evidenceFiles}
              onChange={setEvidenceFiles}
              allowedCategories={cfg.evidenceCategories}
              acceptExtraMime={cfg.acceptExtraMime || []}
              enableOcr
              ocrText={ocrText}
              onOcrTextChange={setOcrText}
              autoOcrOnCapture
              autoOcrOnUpload
              onEntitiesExtracted={(entities) => {
                if (!entities) return;
                setValues((p) => ({
                  ...p,
                  ...('brandName' in p && !p.brandName && entities.brandName ? { brandName: entities.brandName } : {}),
                }));
              }}
              enableCodeDecode={Boolean(cfg.supportsCodeScanner)}
              autoDecodeOnUpload={Boolean(cfg.supportsCodeScanner)}
              onCodeDecoded={async (res) => {
                const nextValues = cfg.codeTargetField ? { ...values, [cfg.codeTargetField]: res.text } : values;
                setValues(nextValues);
                dispatch(executeScan({ endpoint: cfg.endpoint, payload: { ...nextValues, ...(ocrText.trim() ? { ocrText: ocrText.trim() } : {}) } }));
              }}
            />
          )}

          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {loading ? 'Scanning...' : 'Analyze Now'}
          </button>
        </form>

        {error && (
          <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
            {error}
          </div>
        )}
      </div>

      {activeScan && activeResult && <ScanResultPanel scan={activeScan} result={activeResult} />}

      {Array.isArray(bulkResults) && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold">Bulk Link Scan Results ({bulkResults.length})</h2>
          {bulkResults.map((item, idx) => (
            <div key={idx} className="surface-card p-4">
              {item.status === 'ok' ? (
                <ScanResultPanel scan={item.scan} result={item.result} />
              ) : (
                <div className="text-xs text-red-300">
                  <strong>{item.url}:</strong> {item.error}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {cfg.supportsCodeScanner && (
        <BarcodeQrScannerModal
          isOpen={codeScannerOpen}
          onClose={() => setCodeScannerOpen(false)}
          onCapturedPhoto={(file) => {
            setEvidenceFiles((prev) => [
              ...prev.slice(0, 4),
              { id: `${Date.now()}-cap`, file, previewUrl: URL.createObjectURL(file), category: cfg.evidenceCategories?.[0] || 'Supporting document', sizeLabel: `${(file.size / 1024).toFixed(1)} KB` },
            ]);
          }}
          onDetected={async (res) => {
            const nextValues = cfg.codeTargetField ? { ...values, [cfg.codeTargetField]: res.text } : values;
            setValues(nextValues);
            const scanAct = await dispatch(
              executeScan({ endpoint: cfg.endpoint, payload: { ...nextValues, ...(ocrText.trim() ? { ocrText: ocrText.trim() } : {}) } })
            );
            return {
              ok: executeScan.fulfilled.match(scanAct),
              status: executeScan.fulfilled.match(scanAct) ? '200 OK (Scan completed)' : (scanAct.payload || 'Scan error'),
            };
          }}
        />
      )}
    </div>
  );
}
