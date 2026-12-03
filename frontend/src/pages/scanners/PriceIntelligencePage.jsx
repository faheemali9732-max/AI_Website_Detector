import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import toast from 'react-hot-toast';
import { TrendingUp, Play, Loader2, BookmarkPlus, QrCode } from 'lucide-react';
import { executeScan, lookupProductByCode, clearScanState } from '../../redux/slices/scannerSlice';
import apiClient, { extractErrorMessage } from '../../services/apiClient';
import ScanResultPanel from '../../components/common/ScanResultPanel';
import ProofPhotoUpload from '../../components/evidence/ProofPhotoUpload';
import BarcodeQrScannerModal from '../../components/evidence/BarcodeQrScannerModal';

export default function PriceIntelligencePage() {
  const dispatch = useDispatch();
  const { loading, activeScan, activeResult, error } = useSelector((s) => s.scanner);

  const [form, setForm] = useState({
    query: 'Samsung Galaxy A55',
    brandName: '',
    modelNumber: '',
    productCategory: 'Mobile phones',
    country: 'Pakistan',
    barcode: '',
    listedPrice: '119000',
    originalClaimedPrice: '145000',
    referencePrice: '124999',
    shippingCost: '0',
    currency: 'PKR',
    retailer: '',
    sourceUrl: '',
    recordObservation: false,
  });
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [ocrText, setOcrText] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [priceLookupNote, setPriceLookupNote] = useState('');

  useEffect(() => {
    dispatch(clearScanState());
  }, [dispatch]);

  const handleBarcodeLookup = async (code, formatHint = '') => {
    setForm((p) => ({ ...p, barcode: code }));
    setPriceLookupNote('Retrieving product & reference pricing from databases...');
    const act = await dispatch(lookupProductByCode({ code, formatHint, kind: 'barcode' }));
    if (lookupProductByCode.fulfilled.match(act)) {
      const pd = act.payload?.productDetails;
      if (pd?.found) {
        setForm((p) => ({
          ...p,
          query: !p.query || p.query === 'Samsung Galaxy A55' ? pd.productName || p.query : p.query,
          brandName: p.brandName || (pd.brandName !== 'Not available from source' ? pd.brandName : ''),
          modelNumber: p.modelNumber || (pd.modelNumber !== 'Not available from source' ? pd.modelNumber : ''),
          referencePrice:
            pd.pricing?.observedLowest && (!p.referencePrice || p.referencePrice === '124999')
              ? String(pd.pricing.observedLowest)
              : p.referencePrice,
          currency: pd.pricing?.currency && pd.pricing?.observedLowest ? pd.pricing.currency : p.currency,
        }));
        setPriceLookupNote(
          pd.pricing
            ? `Retrieved ${pd.productName} — Reference ${pd.pricing.currency} ${pd.pricing.observedLowest}–${pd.pricing.observedHighest} (${pd.pricing.scope}).`
            : `Retrieved ${pd.productName} from ${pd.matchedProvider}. External market/PKR pricing unavailable from source.`
        );
      } else {
        setPriceLookupNote('Product not found in configured databases — enter manual reference/listed prices or upload price tag.');
      }
    }
  };

  const handleOcrEntities = (entities) => {
    if (!entities) return;
    setForm((p) => ({
      ...p,
      brandName: p.brandName || entities.brandName || '',
      modelNumber: p.modelNumber || entities.modelNumber || '',
      barcode: p.barcode || entities.barcodes?.[0] || '',
      listedPrice: entities.priceItems?.[0]?.amount ? String(entities.priceItems[0].amount) : p.listedPrice,
      currency: entities.priceItems?.[0]?.currency || p.currency,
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
      dispatch(executeScan({ endpoint: '/scans/price', payload: fd, isFormData: true }));
      return;
    }

    dispatch(
      executeScan({
        endpoint: '/scans/price',
        payload: {
          ...form,
          ocrText: ocrText.trim() || undefined,
          listedPrice: form.listedPrice ? Number(form.listedPrice) : null,
          originalClaimedPrice: form.originalClaimedPrice ? Number(form.originalClaimedPrice) : null,
          referencePrice: form.referencePrice ? Number(form.referencePrice) : null,
          shippingCost: form.shippingCost ? Number(form.shippingCost) : 0,
        },
      })
    );
  };

  const handleAddWatchlist = async () => {
    try {
      await apiClient.post('/watchlist', {
        itemType: 'product',
        label: form.query,
        target: form.query,
        targetPrice: form.listedPrice ? Number(form.listedPrice) : null,
        currency: form.currency,
      });
      toast.success('Added product to Price Watchlist!');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const d = activeResult?.rawDetails;

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <TrendingUp className="w-6 h-6 text-cyan-400" /> AI Price Intelligence
            </h1>
            <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              Compare prices across PKR, USD, EUR, and GBP, detect fake anchored discounts, scan barcodes, and extract prices from price tags via OCR.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <QrCode className="w-4 h-4 text-purple-400" /> Scan Barcode
            </button>
            <button
              type="button"
              onClick={handleAddWatchlist}
              className="px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <BookmarkPlus className="w-4 h-4 text-cyan-400" /> Track in Watchlist
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Product Query *</label>
              <input
                type="text"
                value={form.query}
                onChange={(e) => setForm((p) => ({ ...p, query: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Brand Name (Optional)</label>
              <input
                type="text"
                value={form.brandName}
                onChange={(e) => setForm((p) => ({ ...p, brandName: e.target.value }))}
                placeholder="Samsung"
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Model / Barcode</label>
              <input
                type="text"
                value={form.barcode || form.modelNumber}
                onChange={(e) => setForm((p) => ({ ...p, barcode: e.target.value }))}
                placeholder="Barcode or Model"
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Currency</label>
              <select
                value={form.currency}
                onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              >
                {['PKR', 'USD', 'EUR', 'GBP'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Country / Market</label>
              <select
                value={form.country}
                onChange={(e) => setForm((p) => ({ ...p, country: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              >
                {['Pakistan', 'United States', 'United Kingdom', 'Europe', 'UAE', 'Global'].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Retailer Name (Optional)</label>
              <input
                type="text"
                value={form.retailer}
                onChange={(e) => setForm((p) => ({ ...p, retailer: e.target.value }))}
                placeholder="Daraz, PriceOye, Amazon..."
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Product URL (Optional)</label>
              <input
                type="text"
                value={form.sourceUrl}
                onChange={(e) => setForm((p) => ({ ...p, sourceUrl: e.target.value }))}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Current Listed Price</label>
              <input
                type="number"
                value={form.listedPrice}
                onChange={(e) => setForm((p) => ({ ...p, listedPrice: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Claimed &quot;Was&quot; Price</label>
              <input
                type="number"
                value={form.originalClaimedPrice}
                onChange={(e) => setForm((p) => ({ ...p, originalClaimedPrice: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Market Reference Price</label>
              <input
                type="number"
                value={form.referencePrice}
                onChange={(e) => setForm((p) => ({ ...p, referencePrice: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Shipping Cost</label>
              <input
                type="number"
                value={form.shippingCost}
                onChange={(e) => setForm((p) => ({ ...p, shippingCost: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              />
            </div>
          </div>

          <ProofPhotoUpload
            title="Price Tag, Product Photo & Advertisement Screenshot (Optional)"
            subtitle="Upload or capture a price tag / barcode to automatically extract prices and retrieve product records."
            files={evidenceFiles}
            onChange={setEvidenceFiles}
            allowedCategories={['Price tag', 'Advertisement screenshot', 'Product photo', 'Purchase receipt', 'Barcode']}
            enableOcr
            ocrText={ocrText}
            onOcrTextChange={setOcrText}
            onEntitiesExtracted={handleOcrEntities}
            autoOcrOnCapture
            autoOcrOnUpload
            enableCodeDecode
            autoDecodeOnUpload
            onCodeDecoded={async (res) => {
              await handleBarcodeLookup(res.text, res.format);
              dispatch(
                executeScan({
                  endpoint: '/scans/price',
                  payload: { ...form, barcode: res.text, ocrText: ocrText.trim() || undefined },
                })
              );
            }}
          />

          {priceLookupNote && (
            <div className="p-2.5 rounded-xl border text-xs font-mono text-cyan-300" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              {priceLookupNote}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={form.recordObservation}
                onChange={(e) => setForm((p) => ({ ...p, recordObservation: e.target.checked }))}
              />
              <span>Save this retailer price as a verified observation in Price History</span>
            </label>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              Analyze Pricing
            </button>
          </div>
        </form>
        {error && <div className="p-3 rounded-xl bg-red-500/10 text-red-300 text-xs">{error}</div>}
      </div>

      {d && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="surface-card p-4">
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>Observed Average</div>
            <div className="text-xl font-bold font-mono mt-1">{d.observedAverage ?? 'N/A'} {d.currency}</div>
          </div>
          <div className="surface-card p-4">
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>Lowest / Highest</div>
            <div className="text-xl font-bold font-mono mt-1">{d.observedLowest ?? 'N/A'} – {d.observedHighest ?? 'N/A'}</div>
          </div>
          <div className="surface-card p-4">
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>Claimed Discount</div>
            <div className={`text-xl font-bold font-mono mt-1 ${d.fakeDiscountFlag ? 'text-red-400' : 'text-emerald-400'}`}>
              {d.discountPercent !== null ? `${d.discountPercent}%` : 'N/A'} {d.fakeDiscountFlag ? '(Suspicious)' : ''}
            </div>
          </div>
          <div className="surface-card p-4">
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>Price Forecast</div>
            <div className="text-sm font-bold font-mono mt-1">
              {d.pricePrediction ? `${d.pricePrediction.nextEstimatedPrice} ${d.currency} (${d.pricePrediction.trend})` : 'Needs >=4 history points'}
            </div>
          </div>
        </div>
      )}

      {d?.historyPoints?.length > 0 && (
        <div className="surface-card p-6 space-y-3">
          <h2 className="text-sm font-bold">Observed Price History ({d.historyPoints.length} Records)</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={d.historyPoints.map((p) => ({ ...p, dateLabel: new Date(p.observedAt).toLocaleDateString() }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="dateLabel" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <Tooltip />
                <Line type="monotone" dataKey="price" stroke="#06B6D4" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {activeScan && activeResult && <ScanResultPanel scan={activeScan} result={activeResult} />}

      <BarcodeQrScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Scan Product Barcode for Price Check"
        scanMode="barcode"
        onCapturedPhoto={(file) => {
          setEvidenceFiles((prev) => [
            ...prev.slice(0, 4),
            { id: `${Date.now()}-cap`, file, previewUrl: URL.createObjectURL(file), category: 'Price tag', sizeLabel: `${(file.size / 1024).toFixed(1)} KB` },
          ]);
        }}
        onDetected={async (res) => {
          await handleBarcodeLookup(res.text, res.format);
          const act = await dispatch(
            executeScan({
              endpoint: '/scans/price',
              payload: {
                ...form,
                barcode: res.text,
                ocrText: ocrText.trim() || undefined,
                listedPrice: form.listedPrice ? Number(form.listedPrice) : null,
                originalClaimedPrice: form.originalClaimedPrice ? Number(form.originalClaimedPrice) : null,
                referencePrice: form.referencePrice ? Number(form.referencePrice) : null,
                shippingCost: form.shippingCost ? Number(form.shippingCost) : 0,
              },
            })
          );
          return { ok: executeScan.fulfilled.match(act), status: executeScan.fulfilled.match(act) ? '200 OK (Price analyzed)' : (act.payload || 'Price scan error') };
        }}
      />
    </div>
  );
}
