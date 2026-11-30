import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import apiClient, { extractErrorMessage } from '../../services/apiClient';
import ScanResultPanel from '../../components/common/ScanResultPanel';

export default function ScanDetailPage() {
  const { id } = useParams();
  const [scan, setScan] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get(`/scans/${id}`)
      .then((res) => {
        setScan(res.data.data.scan);
        setResult(res.data.data.result);
      })
      .catch((err) => setError(extractErrorMessage(err, 'Unable to load report')));
  }, [id]);

  return (
    <div className="space-y-4">
      <Link to="/dashboard/history" className="text-xs text-cyan-400 hover:underline inline-flex items-center gap-1 no-print">
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Scan History
      </Link>
      {error ? (
        <div className="surface-card p-6 text-red-300 text-sm">{error}</div>
      ) : !scan ? (
        <div className="surface-card p-6 text-sm">Loading report...</div>
      ) : (
        <ScanResultPanel scan={scan} result={result} onFavoriteToggled={(updated) => setScan(updated)} />
      )}
    </div>
  );
}
