import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { Loader2, Play, Shield, KeyRound, Copy, QrCode } from 'lucide-react';
import { executeScan, lookupProductByCode, clearScanState } from '../../redux/slices/scannerSlice';
import ScanResultPanel from '../../components/common/ScanResultPanel';
import ProofPhotoUpload from '../../components/evidence/ProofPhotoUpload';
import BarcodeQrScannerModal from '../../components/evidence/BarcodeQrScannerModal';

const SCANNER_CONFIGS = {
  website: {
    title: 'AI Website Detection Engine',
    subtitle: 'Analyze URLs for SSL validity, RDAP domain age, security headers, homographs, brand impersonation, and ML phishing probability.',
    endpoint: '/scans/website',
    fields: [{ name: 'url', label: 'Website URL', type: 'text', required: true, placeholder: 'https://example.com' }],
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
    title: 'AI Brand & Physical Product Verification',
    subtitle: 'Verify website brand impersonation OR physical product/brand consistency using logos, packaging photos, QR codes, and barcodes.',
    endpoint: '/scans/brand',
    evidenceTitle: 'Brand Logo, Product & Packaging Evidence (Optional)',
    evidenceCategories: ['Brand logo', 'Product photo', 'Packaging photo', 'Authenticity label', 'QR code', 'Barcode'],
    supportsCodeScanner: true,
    codeTargetField: 'qrPayload',
    fields: [
      { name: 'mode', label: 'Verification Mode', type: 'select', options: ['physical', 'website'], defaultValue: 'physical' },
      { name: 'brandName', label: 'Claimed Brand Name', type: 'text', placeholder: 'Nike, PayPal, Daraz, Samsung' },
      { name: 'productName', label: 'Product Name (Physical Mode)', type: 'text', placeholder: 'Air Zoom Pegasus' },
      { name: 'modelNumber', label: 'Model Number (Optional)', type: 'text', placeholder: 'Model / SKU' },
      { name: 'manufacturerId', label: 'Manufacturer Identifier (Optional)', type: 'text', placeholder: 'Manufacturer code or ID' },
      { name: 'barcode', label: 'Barcode (Optional)', type: 'text', placeholder: 'UPC / EAN / GTIN' },
      { name: 'qrPayload', label: 'QR Code Content (Optional)', type: 'text', placeholder: 'Decoded QR payload' },
      { name: 'targetDomainOrUrl', label: 'Website or Domain (Optional in Physical Mode)', type: 'text', placeholder: 'https://paypa1-support.tk' },
    ],
  },
  screenshot: {
    title: 'Upload Screenshot for Analysis',
    subtitle: 'Analyze uploaded screenshots (login pages, fake ads, shopping offers, scam messages, payment requests) using OCR and forensics—URL is optional.',
    endpoint: '/scans/screenshot',
    evidenceTitle: 'Upload Screenshot (Drag & Drop, Paste Ctrl+V, or Camera)',
    evidenceCategories: ['Advertisement screenshot', 'Supporting document', 'Price tag', 'QR code'],
    fields: [
      {
        name: 'screenshotContext',
        label: 'Screenshot Category',
        type: 'select',
        options: ['suspicious_login', 'fake_ad', 'shopping_offer', 'fraudulent_message', 'payment_request', 'brand_impersonation', 'social_promotion'],
        defaultValue: 'suspicious_login',
      },
      { name: 'url', label: 'Website URL (Optional Alternative Mode)', type: 'text', placeholder: 'https://example.com (optional when screenshot uploaded)' },
    ],
  },
  shopping: {
    title: 'Online Shopping Scam Detector',
    subtitle: 'Verify e-commerce sellers, product photos, QR codes, barcodes, price tags, or receipts—website URL is optional.',
    endpoint: '/scans/shopping',
    evidenceTitle: 'Product, Packaging, Receipt & Ad Evidence (Optional)',
    evidenceCategories: ['Product photo', 'Packaging photo', 'Advertisement screenshot', 'Purchase receipt', 'Price tag', 'QR code', 'Barcode'],
    supportsCodeScanner: true,
    codeTargetField: 'barcode',
    fields: [
      { name: 'productName', label: 'Product Name', type: 'text', placeholder: 'Wireless Noise-Canceling Headphones' },
      { name: 'sellerName', label: 'Seller / Store Name', type: 'text', placeholder: 'Example Mart' },
      { name: 'productCategory', label: 'Product Category', type: 'text', placeholder: 'Electronics, Shoes, Watches...' },
      { name: 'listedPrice', label: 'Listed Price', type: 'number', placeholder: '150' },
      { name: 'currency', label: 'Currency', type: 'select', options: ['USD', 'PKR', 'EUR', 'GBP'], defaultValue: 'USD' },
      { name: 'discountClaimPercent', label: 'Advertised Discount % (Optional)', type: 'number', placeholder: '85' },
      { name: 'barcode', label: 'Barcode (Optional)', type: 'text', placeholder: 'UPC / EAN' },
      { name: 'qrPayload', label: 'Product QR Content (Optional)', type: 'text', placeholder: 'Decoded QR content' },
      { name: 'storeUrl', label: 'Shopping Website URL (Optional)', type: 'text', placeholder: 'https://shop-example.com' },
      { name: 'paymentMethodsText', label: 'Requested Payment Methods', type: 'text', placeholder: 'COD, Credit Card, or Advance Crypto/Wallet' },
      { name: 'returnPolicyText', label: 'Return / Refund Policy Excerpt', type: 'textarea', placeholder: 'Paste store return policy if listed...' },
    ],
  },
  reviews: {
    title: 'AI Fake Review Detector',
    subtitle: 'Analyze review text, star ratings, or uploaded review screenshots using NLP and OCR—no URL required.',
    endpoint: '/scans/reviews',
    evidenceTitle: 'Review Screenshot Upload (Optional)',
    evidenceCategories: ['Advertisement screenshot', 'Supporting document'],
    fields: [
      { name: 'productName', label: 'Product Name', type: 'text', placeholder: 'Wireless Headphones' },
      { name: 'reviewsText', label: 'Reviews (one per line, optionally prefix with "5|" star rating)', type: 'textarea', placeholder: '5|Best product ever 100% genuine must buy!\n5|Product arrived broken and is a total scam.' },
    ],
  },
  phone: {
    title: 'Phone Number Spam Checker',
    subtitle: 'Validate international E.164 format, detect country/prefix patterns, and check community spam reports without exposing private owners.',
    endpoint: '/scans/phone',
    fields: [
      { name: 'countryCode', label: 'Default Country Code', type: 'text', defaultValue: '+92', placeholder: '+92' },
      { name: 'phoneNumber', label: 'Phone Number', type: 'text', required: true, placeholder: '+923001234567' },
    ],
  },
  email: {
    title: 'Email Security Scanner',
    subtitle: 'Analyze email address, message text, uploaded email screenshots (OCR), .eml files, and optional SPF/DKIM/DMARC headers.',
    endpoint: '/scans/email',
    evidenceTitle: 'Email Screenshot or .EML File Upload (Optional)',
    evidenceCategories: ['Supporting document', 'Advertisement screenshot'],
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
    title: 'SMS & WhatsApp Scam Detector',
    subtitle: 'Analyze suspicious message text or uploaded message screenshots in English, Urdu, or Roman Urdu—no URL required.',
    endpoint: '/scans/message',
    evidenceTitle: 'Message Screenshot Upload (Optional, Supports EN/UR OCR)',
    evidenceCategories: ['Advertisement screenshot', 'Supporting document'],
    fields: [
      { name: 'channel', label: 'Channel', type: 'select', options: ['whatsapp', 'sms'], defaultValue: 'whatsapp' },
      { name: 'senderNumber', label: 'Sender Number (Optional)', type: 'text', placeholder: '+923001234567' },
      { name: 'messageText', label: 'Suspicious Message Text', type: 'textarea', placeholder: 'Aapka Easypaisa account block hone wala hai, OTP bhejen... (or upload screenshot below)' },
    ],
  },
  conversation: {
    title: 'AI Scam Conversation Analyzer',
    subtitle: 'Identify emotional manipulation, secrecy requests, romance scam appeals, extortion, and financial pressure.',
    endpoint: '/scans/conversation',
    fields: [{ name: 'conversationText', label: 'Paste Conversation Excerpt', type: 'textarea', required: true, placeholder: 'Paste suspicious chat transcript...' }],
  },
  breach: {
    title: 'Data Breach Checker',
    subtitle: 'Check email exposure via authorized breach intelligence providers (never displays leaked passwords).',
    endpoint: '/scans/breach',
    fields: [{ name: 'email', label: 'Email Address to Check', type: 'email', required: true, placeholder: 'you@example.com' }],
  },
  password: {
    title: 'Password Security Toolkit',
    subtitle: 'Check password strength, generate cryptographically random passwords, and verify breach exposure via k-anonymity SHA-1 prefix.',
    endpoint: '/scans/password-check',
    isPasswordToolkit: true,
    fields: [
      { name: 'password', label: 'Password to Evaluate (never stored or logged)', type: 'password', required: true, placeholder: 'Enter password to test' },
      { name: 'checkCompromised', label: 'Check HIBP Pwned Passwords via 5-char SHA-1 prefix', type: 'checkbox', defaultValue: true },
    ],
  },
  fakenews: {
    title: 'AI Fake News & Misinformation Checker',
    subtitle: 'Analyze news headlines, claims, text, or uploaded news screenshots via OCR & fact-check registries—article URL is optional.',
    endpoint: '/scans/fakenews',
    evidenceTitle: 'News Screenshot Upload (Optional)',
    evidenceCategories: ['Advertisement screenshot', 'Supporting document'],
    fields: [
      { name: 'claimText', label: 'News Headline, Article Text, or Claim', type: 'textarea', placeholder: 'Enter the claim or upload a news screenshot below...' },
      { name: 'articleUrl', label: 'Article URL (Optional)', type: 'text', placeholder: 'https://news-example.com/article' },
    ],
  },
  social: {
    title: 'Social Media Scam Detector',
    subtitle: 'Analyze suspicious giveaways, fake brand support posts, or ad screenshots.',
    endpoint: '/scans/social',
    evidenceTitle: 'Social Post / Ad Screenshot (Optional)',
    evidenceCategories: ['Advertisement screenshot', 'Supporting document'],
    fields: [
      { name: 'contentText', label: 'Post / Ad Caption Text', type: 'textarea', placeholder: 'DM to claim giveaway or pay verification fee...' },
      { name: 'profileOrPostUrl', label: 'Profile or Post Link (Optional)', type: 'text', placeholder: 'https://...' },
    ],
  },
  job: {
    title: 'AI Job Scam Detector',
    subtitle: 'Analyze job ads, recruiter emails, offer letters, or job screenshots—company URL is optional.',
    endpoint: '/scans/job',
    evidenceTitle: 'Job Advertisement Screenshot or Offer Letter (Optional)',
    evidenceCategories: ['Advertisement screenshot', 'Supporting document'],
    acceptExtraMime: ['application/pdf', 'text/plain'],
    fields: [
      { name: 'companyName', label: 'Claimed Company Name', type: 'text', placeholder: 'Acme Global' },
      { name: 'jobTitle', label: 'Job Title', type: 'text', placeholder: 'Remote Data Analyst' },
      { name: 'contactEmail', label: 'Recruiter Email (Optional)', type: 'email', placeholder: 'hr@gmail.com' },
      { name: 'salaryOffer', label: 'Promised Salary (Optional)', type: 'text', placeholder: '$500/day' },
      { name: 'jobDescription', label: 'Job Offer / Recruitment Text', type: 'textarea', placeholder: 'Earn $500 daily from home, pay refundable registration fee...' },
      { name: 'companyWebsite', label: 'Company URL (Optional)', type: 'text', placeholder: 'https://company-example.com' },
    ],
  },
  investment: {
    title: 'AI Investment Scam Detector',
    subtitle: 'Analyze investment offers, promised returns, and ad screenshots—website URL is optional.',
    endpoint: '/scans/investment',
    evidenceTitle: 'Investment Ad Screenshot or Proof Photo (Optional)',
    evidenceCategories: ['Advertisement screenshot', 'Supporting document'],
    fields: [
      { name: 'platformName', label: 'Platform / Scheme Name', type: 'text', placeholder: 'CryptoMax ROI' },
      { name: 'promisedReturns', label: 'Promised Returns', type: 'text', placeholder: '40% weekly guaranteed' },
      { name: 'pitchText', label: 'Investment Offer / Pitch Text', type: 'textarea', placeholder: 'Guaranteed 40% weekly ROI, deposit USDT before slots close...' },
      { name: 'platformUrl', label: 'Platform Website URL (Optional)', type: 'text', placeholder: 'https://invest-example.xyz' },
    ],
  },
  payment: {
    title: 'Payment Safety Checker',
    subtitle: 'Verify payment links, payment QR codes, payment request screenshots, or instructions (never enter card numbers, CVV, or PINs).',
    endpoint: '/scans/payment',
    evidenceTitle: 'Payment QR or Payment Request Screenshot (Optional)',
    evidenceCategories: ['QR code', 'Advertisement screenshot', 'Purchase receipt'],
    supportsCodeScanner: true,
    codeTargetField: 'qrPayload',
    fields: [
      { name: 'paymentUrl', label: 'Checkout / Payment Link (Optional)', type: 'text', placeholder: 'https://checkout-example.com/pay' },
      { name: 'qrPayload', label: 'Decoded Payment QR Content (Optional)', type: 'text', placeholder: 'upi://... or payment URL' },
      { name: 'instructionText', label: 'Payment Request Text / Instructions', type: 'textarea', placeholder: 'Send via friends & family or share OTP...' },
    ],
  },
};

function isBarcodeDetection(res, values) {
  if (!('barcode' in values)) return false;
  const text = String(res?.text || '').trim();
  const hasGs1 = /[\u001d]|^\](d2|C1|Q3|e0)|^\((?:00|01|02)\)/.test(text);
  const isIsbn10 = /^\d{9}[\dX]$/i.test(text.replace(/[-\s]/g, ''));
  return (
    /^\d{8,14}$/.test(text) ||
    isIsbn10 ||
    hasGs1 ||
    /EAN|UPC|CODE_128|CODE_93|CODE_39|ITF|DATA_MATRIX|PDF_417|CODABAR|AZTEC/i.test(res?.format || '')
  );
}

function generateStrongPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*()-_=+';
  const arr = new Uint32Array(16);
  window.crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

export default function ConfigScannerPage({ scannerKey }) {
  const cfg = SCANNER_CONFIGS[scannerKey];
  const dispatch = useDispatch();
  const { loading, activeScan, activeResult, bulkResults, error } = useSelector((s) => s.scanner);

  const [values, setValues] = useState({});
  const [generatedPw, setGeneratedPw] = useState('');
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
    setGeneratedPw('');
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

    if (scannerKey === 'reviews') {
      payload.reviews = String(values.reviewsText || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const match = line.match(/^([1-5])\|(.*)$/);
          return match ? { rating: Number(match[1]), text: match[2].trim() } : { rating: 5, text: line };
        });
      delete payload.reviewsText;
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
              <QrCode className="w-4 h-4 text-cyan-400" /> Scan QR / Barcode
            </button>
          )}
        </div>

        {cfg.isPasswordToolkit && (
          <div className="p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
            <div className="space-y-1">
              <div className="text-xs font-bold flex items-center gap-1.5 text-cyan-400">
                <KeyRound className="w-4 h-4" /> Cryptographic Password Generator
              </div>
              {generatedPw && <div className="font-mono text-sm text-emerald-400">{generatedPw}</div>}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setGeneratedPw(generateStrongPassword())}
                className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold cursor-pointer"
              >
                Generate 16-Char Password
              </button>
              {generatedPw && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(generatedPw);
                    toast.success('Copied generated password');
                  }}
                  className="px-3 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
              )}
            </div>
          </div>
        )}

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
                  ...('productName' in p && !p.productName && entities.productName ? { productName: entities.productName } : {}),
                  ...('modelNumber' in p && !p.modelNumber && entities.modelNumber ? { modelNumber: entities.modelNumber } : {}),
                  ...('barcode' in p && !p.barcode && entities.barcodes?.[0] ? { barcode: entities.barcodes[0] } : {}),
                  ...('listedPrice' in p && !p.listedPrice && entities.priceItems?.[0]?.amount ? { listedPrice: String(entities.priceItems[0].amount) } : {}),
                }));
              }}
              enableCodeDecode={Boolean(cfg.supportsCodeScanner)}
              autoDecodeOnUpload={Boolean(cfg.supportsCodeScanner)}
              onCodeDecoded={async (res) => {
                const isBc = isBarcodeDetection(res, values);
                const nextValues = isBc
                  ? { ...values, barcode: res.text }
                  : cfg.codeTargetField
                    ? { ...values, [cfg.codeTargetField]: res.text }
                    : values;
                setValues(nextValues);
                const act = await dispatch(lookupProductByCode({ code: res.text, formatHint: res.format, ocrText }));
                if (lookupProductByCode.fulfilled.match(act) && act.payload?.productDetails?.found) {
                  const pd = act.payload.productDetails;
                  setValues((p) => ({
                    ...p,
                    ...('brandName' in p && !p.brandName && pd.brandName !== 'Not available from source' ? { brandName: pd.brandName } : {}),
                    ...('productName' in p && !p.productName && pd.productName !== 'Not available from source' ? { productName: pd.productName } : {}),
                    ...('modelNumber' in p && !p.modelNumber && pd.modelNumber !== 'Not available from source' ? { modelNumber: pd.modelNumber } : {}),
                  }));
                }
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
            const isBc = isBarcodeDetection(res, values);
            const nextValues = isBc
              ? { ...values, barcode: res.text }
              : cfg.codeTargetField
                ? { ...values, [cfg.codeTargetField]: res.text }
                : values;
            setValues(nextValues);
            const act = await dispatch(lookupProductByCode({ code: res.text, formatHint: res.format, ocrText }));
            if (lookupProductByCode.fulfilled.match(act) && act.payload?.productDetails?.found) {
              const pd = act.payload.productDetails;
              setValues((p) => ({
                ...p,
                ...('brandName' in p && !p.brandName && pd.brandName !== 'Not available from source' ? { brandName: pd.brandName } : {}),
                ...('productName' in p && !p.productName && pd.productName !== 'Not available from source' ? { productName: pd.productName } : {}),
                ...('modelNumber' in p && !p.modelNumber && pd.modelNumber !== 'Not available from source' ? { modelNumber: pd.modelNumber } : {}),
              }));
            }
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
