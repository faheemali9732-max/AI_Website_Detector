import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Flag, ShieldAlert, PhoneCall } from 'lucide-react';
import apiClient, { extractErrorMessage } from '../../services/apiClient';

export default function CommunityReportsPage() {
  const [category, setCategory] = useState('website');
  const [target, setTarget] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');

  const [phoneNum, setPhoneNum] = useState('');
  const [phoneCat, setPhoneCat] = useState('spam');
  const [phoneDesc, setPhoneDesc] = useState('');

  const { data: confirmedData, refetch: refetchConfirmed } = useQuery({
    queryKey: ['community-confirmed'],
    queryFn: async () => (await apiClient.get('/community/reports?status=confirmed')).data.data,
  });

  const { data: myData, refetch: refetchMine } = useQuery({
    queryKey: ['community-mine'],
    queryFn: async () => (await apiClient.get('/community/reports?status=mine')).data.data,
  });

  const handleCreateReport = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/community/reports', { category, target, title, description, evidenceNotes });
      toast.success(res.data.message);
      setTarget('');
      setTitle('');
      setDescription('');
      setEvidenceNotes('');
      refetchConfirmed();
      refetchMine();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handlePhoneReport = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/community/phone-reports', { phoneNumber: phoneNum, category: phoneCat, description: phoneDesc });
      toast.success('Phone spam report submitted for moderation.');
      setPhoneNum('');
      setPhoneDesc('');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card p-6 space-y-4">
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Flag className="w-5 h-5 text-cyan-400" /> Report a Scam or Fraudulent Entity
          </h1>
          <form onSubmit={handleCreateReport} className="space-y-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            >
              {['website', 'link', 'product', 'seller', 'advertisement', 'message', 'job', 'investment', 'other'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              type="text"
              required
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="Suspicious URL, seller name, or ad identifier"
              className="w-full px-3 py-2 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            />
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short summary title"
              className="w-full px-3 py-2 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            />
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what happened..."
              className="w-full p-3 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            />
            <input
              type="text"
              value={evidenceNotes}
              onChange={(e) => setEvidenceNotes(e.target.value)}
              placeholder="Optional evidence notes"
              className="w-full px-3 py-2 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer">
              Submit for Moderation
            </button>
          </form>
        </div>

        <div className="surface-card p-6 space-y-4">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <PhoneCall className="w-5 h-5 text-amber-400" /> Report Spam Phone Number
          </h2>
          <form onSubmit={handlePhoneReport} className="space-y-3">
            <input
              type="text"
              required
              value={phoneNum}
              onChange={(e) => setPhoneNum(e.target.value)}
              placeholder="+923001234567"
              className="w-full px-3 py-2 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            />
            <select
              value={phoneCat}
              onChange={(e) => setPhoneCat(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            >
              {['spam', 'phishing', 'impersonation', 'lottery_scam', 'fraud', 'telemarketing', 'other'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <textarea
              rows={3}
              required
              value={phoneDesc}
              onChange={(e) => setPhoneDesc(e.target.value)}
              placeholder="Describe the call or SMS behavior..."
              className="w-full p-3 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold cursor-pointer">
              Report Number
            </button>
          </form>
        </div>
      </div>

      {/* Confirmed Reports */}
      <div className="surface-card p-6 space-y-3">
        <h2 className="text-base font-bold flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-red-400" /> Moderator-Confirmed Community Threat Alerts
        </h2>
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          {confirmedData?.disclaimer}
        </p>
        <div className="space-y-2">
          {(confirmedData?.reports || []).map((r) => (
            <div key={r._id} className="p-4 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">{r.title}</span>
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-red-500/15 text-red-400 uppercase">{r.category}</span>
              </div>
              <div className="text-xs font-mono text-cyan-400 mt-1 break-all">{r.target}</div>
              <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>{r.description}</p>
            </div>
          ))}
        </div>
      </div>

      {/* My Submissions */}
      <div className="surface-card p-6 space-y-3">
        <h2 className="text-base font-bold">My Submitted Reports ({myData?.reports?.length || 0})</h2>
        <div className="space-y-2">
          {(myData?.reports || []).map((r) => (
            <div key={r._id} className="p-3 rounded-xl border flex items-center justify-between text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="font-semibold">{r.title}</div>
                <div className="font-mono" style={{ color: 'var(--text-secondary)' }}>{r.target}</div>
              </div>
              <span className="uppercase px-2 py-0.5 rounded bg-slate-700/50 font-semibold">{r.moderationStatus}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
