import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { History, Search, Star, Trash2, Eye, GitCompare } from 'lucide-react';
import apiClient, { extractErrorMessage } from '../../services/apiClient';
import RiskBadge from '../../components/common/RiskBadge';

export default function ScanHistoryPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [scanType, setScanType] = useState('');
  const [riskCategory, setRiskCategory] = useState('');
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [compareIds, setCompareIds] = useState([]);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['scan-history', page, search, scanType, riskCategory, favoriteOnly],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: '12',
        ...(search ? { search } : {}),
        ...(scanType ? { scanType } : {}),
        ...(riskCategory ? { riskCategory } : {}),
        ...(favoriteOnly ? { favoriteOnly: 'true' } : {}),
      });
      const res = await apiClient.get(`/scans/history?${params}`);
      return res.data.data;
    },
  });

  const handleDelete = async (id) => {
    try {
      await apiClient.delete(`/scans/${id}`);
      toast.success('Scan deleted');
      refetch();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleToggleFav = async (id) => {
    try {
      await apiClient.patch(`/scans/${id}/favorite`);
      refetch();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const toggleCompare = (id) => {
    setCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 2 ? [...prev, id] : [prev[1], id]));
  };

  const items = data?.items || [];
  const pagination = data?.pagination || { page: 1, totalPages: 1, total: 0 };
  const comparedItems = items.filter((i) => compareIds.includes(i._id));

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <History className="w-6 h-6 text-cyan-400" /> Scan History & Reports ({pagination.total})
            </h1>
            <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
              Search, filter, favorite, compare, and export your AI Website Detector reports.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input type="checkbox" checked={favoriteOnly} onChange={(e) => { setFavoriteOnly(e.target.checked); setPage(1); }} />
            <span>Favorites Only</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search URL, product, phone, message..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            />
          </div>
          <select
            value={scanType}
            onChange={(e) => { setScanType(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-xl border text-sm"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          >
            <option value="">All Scan Types</option>
            {['universal', 'website', 'link', 'domain', 'brand', 'screenshot', 'payment', 'product', 'price', 'shopping', 'reviews', 'phone', 'email', 'message', 'conversation', 'qr', 'file', 'image', 'deepfake', 'document', 'breach', 'password', 'fakenews', 'social', 'job', 'investment'].map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <select
            value={riskCategory}
            onChange={(e) => { setRiskCategory(e.target.value); setPage(1); }}
            className="px-3 py-2 rounded-xl border text-sm"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          >
            <option value="">All Risk Categories</option>
            {['Low observed risk', 'Moderate risk', 'Suspicious', 'High risk', 'Inconclusive'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {comparedItems.length === 2 && (
        <div className="surface-card p-5 space-y-3 border-cyan-500/40">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold flex items-center gap-2 text-cyan-400">
              <GitCompare className="w-4 h-4" /> Side-by-Side Report Comparison
            </h2>
            <button type="button" onClick={() => setCompareIds([])} className="text-xs text-slate-400 hover:underline cursor-pointer">
              Clear
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {comparedItems.map((c) => (
              <div key={c._id} className="p-4 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
                <div className="text-xs uppercase font-bold text-cyan-400">{c.scanType}</div>
                <div className="text-sm font-semibold break-all">{c.target}</div>
                <RiskBadge category={c.riskCategory} score={c.riskScore} />
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>{c.summary}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="surface-card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm">Loading scan history...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>
            No matching scan reports found.
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {items.map((item) => (
              <div key={item._id} className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-800/20">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-600/20 text-cyan-300">
                      {item.scanType}
                    </span>
                    <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-sm font-semibold truncate">{item.target}</div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto justify-start sm:justify-end">
                  <RiskBadge category={item.riskCategory} score={item.riskScore} />
                  <button
                    type="button"
                    onClick={() => toggleCompare(item._id)}
                    title="Select for comparison"
                    aria-label="Select for comparison"
                    className={`p-2 sm:p-1.5 min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded-lg border cursor-pointer ${compareIds.includes(item._id) ? 'border-cyan-400 text-cyan-400' : ''}`}
                    style={!compareIds.includes(item._id) ? { borderColor: 'var(--border-subtle)' } : undefined}
                  >
                    <GitCompare className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleFav(item._id)}
                    title="Favorite"
                    aria-label="Toggle favorite"
                    className="p-2 sm:p-1.5 min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded-lg border cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Star className={`w-4 h-4 ${item.isFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
                  </button>
                  <Link
                    to={`/dashboard/history/${item._id}`}
                    className="px-3 py-2 sm:py-1.5 min-h-[36px] sm:min-h-0 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" /> View
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDelete(item._id)}
                    title="Delete"
                    aria-label="Delete scan report"
                    className="p-2 sm:p-1.5 min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center rounded-lg border text-red-400 hover:bg-red-500/10 cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {pagination.totalPages > 1 && (
        <div className="flex justify-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="px-3 py-1.5 rounded-lg border text-xs disabled:opacity-40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            Previous
          </button>
          <span className="px-3 py-1.5 text-xs font-mono">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-lg border text-xs disabled:opacity-40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
