import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import apiClient, { extractErrorMessage } from '../services/apiClient';
import BrandLogo from '../components/common/BrandLogo';
import RiskBadge from '../components/common/RiskBadge';

export default function SharedReportPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get(`/scans/shared/${token}`)
      .then((res) => setData(res.data.data))
      .catch((err) => setError(extractErrorMessage(err, 'Shared report not found.')));
  }, [token]);

  return (
    <div className="min-h-screen p-6" style={{ backgroundColor: 'var(--bg-midnight)', color: 'var(--text-primary)' }}>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <BrandLogo size="sm" />
          <Link to="/" className="text-xs text-cyan-400 hover:underline">
            AI Website Detector Home
          </Link>
        </div>

        {error ? (
          <div className="surface-card p-8 text-center text-red-300">{error}</div>
        ) : !data ? (
          <div className="surface-card p-8 text-center">Loading shared security report...</div>
        ) : (
          <div className="surface-card p-6 space-y-5">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <div>
                <div className="text-xs uppercase text-cyan-400 font-semibold">
                  Shared Security Report ({data.scan.scanType})
                  {data.result?.classification?.label ? ` • ${data.result.classification.label}` : ''}
                </div>
                <h1 className="text-xl font-bold mt-1 break-all">{data.scan.target}</h1>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(data.result?.authenticityAssessment?.verificationStatus || data.result?.authenticityAssessment?.classification) && (
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
                    {data.result.authenticityAssessment.verificationStatus || data.result.authenticityAssessment.classification}
                  </span>
                )}
                <RiskBadge category={data.scan.riskCategory} score={data.scan.riskScore} />
              </div>
            </div>
            {data.result?.utilityBillDetails && (
              <div className="p-3 rounded-xl border text-xs space-y-1" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
                <div className="font-bold text-cyan-400">Utility Bill Verification (Sensitive IDs Redacted)</div>
                <div><strong>Provider:</strong> {data.result.utilityBillDetails.providerName}</div>
                <div><strong>Reference No:</strong> {data.result.utilityBillDetails.referenceNumber}</div>
                <div><strong>Consumer ID:</strong> {data.result.utilityBillDetails.consumerNumber}</div>
                <div><strong>Billing Month:</strong> {data.result.utilityBillDetails.billingMonth}</div>
              </div>
            )}
            <div className="space-y-2">
              <h2 className="text-sm font-semibold">Risk Factors</h2>
              {(data.result?.riskFactors || []).length === 0 ? (
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>No weighted risk factors recorded.</div>
              ) : (
                (data.result?.riskFactors || []).map((f, i) => (
                  <div key={i} className="p-3 rounded-xl border text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
                    <div className="font-semibold">{f.title}</div>
                    <div style={{ color: 'var(--text-secondary)' }}>{f.evidence}</div>
                  </div>
                ))
              )}
            </div>

            {data.result?.productDetails && (
              <div className="p-3 rounded-xl border text-xs space-y-1" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
                <div className="font-bold text-emerald-400">Product Catalog Record</div>
                <div><strong>Name:</strong> {data.result.productDetails.productName}</div>
                <div><strong>Brand:</strong> {data.result.productDetails.brandName}</div>
                <div><strong>Status:</strong> {data.result.productDetails.statusLabel}</div>
              </div>
            )}

            {data.result?.manufacturerVerification && (
              <div className="p-3 rounded-xl border text-xs space-y-1" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
                <div className="font-bold text-blue-400">Manufacturer Reference</div>
                <div><strong>Claimed Brand:</strong> {data.result.manufacturerVerification.claimedBrand || 'N/A'}</div>
                <div><strong>Official Domains:</strong> {data.result.manufacturerVerification.officialDomains?.join(', ') || 'Manufacturer verification unavailable'}</div>
              </div>
            )}

            {data.result?.aiInsights?.available && (
              <div className="p-3 rounded-xl border text-xs space-y-1" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
                <div className="font-bold text-purple-400">AI Explanation ({data.result.aiInsights.model || 'Gemini AI'})</div>
                {data.result.aiInsights.summary && <div>{data.result.aiInsights.summary}</div>}
              </div>
            )}

            {data.result?.limitations?.length > 0 && (
              <div className="p-3 rounded-xl border text-xs space-y-1" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
                <div className="font-bold text-amber-400">Limitations</div>
                <ul className="space-y-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {data.result.limitations.map((l, i) => (
                    <li key={i}>• {l}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
