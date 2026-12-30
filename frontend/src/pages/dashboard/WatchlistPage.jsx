import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Bookmark, Plus, Trash2 } from 'lucide-react';
import apiClient, { extractErrorMessage } from '../../services/apiClient';

export default function WatchlistPage() {
  const [itemType, setItemType] = useState('domain');
  const [label, setLabel] = useState('');
  const [target, setTarget] = useState('');

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['watchlist'],
    queryFn: async () => {
      const res = await apiClient.get('/watchlist');
      return res.data.data.items || [];
    },
  });

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/watchlist', {
        itemType,
        label,
        target,
      });
      toast.success('Added to watchlist');
      setLabel('');
      setTarget('');
      refetch();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleRemove = async (id) => {
    try {
      await apiClient.delete(`/watchlist/${id}`);
      toast.success('Removed from watchlist');
      refetch();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-4">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Bookmark className="w-6 h-6 text-cyan-400" /> Personal Security Watchlist
        </h1>
        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            value={itemType}
            onChange={(e) => setItemType(e.target.value)}
            className="px-3 py-2 rounded-xl border text-sm"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          >
            <option value="domain">Domain / Website</option>
            <option value="brand">Official Brand</option>
            <option value="seller">Online Store / Merchant</option>
          </select>
          <input
            type="text"
            required
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Label (e.g. Official Portal)"
            className="px-3 py-2 rounded-xl border text-sm"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          />
          <input
            type="text"
            required
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="Domain, website URL, or store"
            className="px-3 py-2 rounded-xl border text-sm"
            style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <Plus className="w-4 h-4" /> Add Item
          </button>
        </form>
      </div>

      <div className="surface-card divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
        {isLoading ? (
          <div className="p-6 text-sm">Loading watchlist...</div>
        ) : !data?.length ? (
          <div className="p-6 text-sm" style={{ color: 'var(--text-secondary)' }}>Your watchlist is empty.</div>
        ) : (
          data.map((w) => (
            <div key={w._id} className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300">{w.itemType}</span>
                  <span className="font-semibold text-sm">{w.label}</span>
                </div>
                <div className="text-xs font-mono mt-1" style={{ color: 'var(--text-secondary)' }}>
                  {w.target} {w.targetPrice ? `• Alert below ${w.targetPrice} ${w.currency}` : ''}
                </div>
              </div>
              <button type="button" onClick={() => handleRemove(w._id)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/10 cursor-pointer">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
