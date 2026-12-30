import React, { useState } from 'react';
import toast from 'react-hot-toast';
import {
  Download,
  FileText,
  Printer,
  Share2,
  Star,
  AlertCircle,
  CheckCircle2,
  Info,
  Cpu,
  ChevronDown,
  ChevronUp,
  History,
} from 'lucide-react';
import RiskBadge, { getRiskStyle } from './RiskBadge';
import apiClient, { extractErrorMessage } from '../../services/apiClient';

const AUTH_BADGE_COLORS = {
  green: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300',
  blue: 'bg-blue-500/20 border-blue-500/40 text-blue-300',
  orange: 'bg-orange-500/20 border-orange-500/40 text-orange-300',
  red: 'bg-red-500/20 border-red-500/40 text-red-300',
  yellow: 'bg-amber-500/20 border-amber-500/40 text-amber-300',
};

export default function ScanResultPanel({ scan, result, onFavoriteToggled }) {
  const [showRaw, setShowRaw] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [histLoading, setHistLoading] = useState(false);
  const [historyIntel, setHistoryIntel] = useState(null);

  if (!scan || !result) return null;

  const isWebScan = ['website', 'domain', 'link'].includes(scan?.scanType) || Boolean(result?.rawDetails?.domain);

  const handleLoadHistoryIntel = async () => {
    const targetDomain = result?.rawDetails?.domain || result?.rawDetails?.url || scan?.target;
    if (!targetDomain) return;
    setHistLoading(true);
    try {
      const res = await apiClient.post('/scans/history-intel', { target: targetDomain });
      setHistoryIntel(res.data.data.historyIntel);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Historical lookup unavailable.'));
    } finally {
      setHistLoading(false);
    }
  };

  const score = result.overallRiskScore;
  const { bar } = getRiskStyle(result.riskCategory);

  const handleExportPdf = async () => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text('AI Website Detector — Security Report', 14, 20);
    doc.setFontSize(10);
    doc.text('Detect. Verify. Protect.', 14, 27);
    doc.line(14, 30, 196, 30);

    doc.setFontSize(11);
    doc.text(`Scan ID: ${scan._id}`, 14, 38);
    doc.text(`Scan Type: ${scan.scanType}${result.classification?.label ? ` (${result.classification.label})` : ''}`, 14, 45);
    doc.text(`Target: ${String(scan.target).slice(0, 75)}`, 14, 52);
    doc.text(
      `Risk Score: ${score !== null && score !== undefined ? `${score}/100` : 'Verification Incomplete'} (${result.riskCategory})`,
      14,
      59
    );
    doc.text(`Timestamp: ${new Date(scan.createdAt).toLocaleString()}`, 14, 66);

    let y = 76;
    const ensurePageSpace = (needed = 14) => {
      if (y + needed > 275) {
        doc.addPage();
        y = 20;
      }
    };

    if (result.authenticityAssessment?.verificationStatus || result.authenticityAssessment?.classification) {
      ensurePageSpace(14);
      doc.setFontSize(10.5);
      doc.text(
        `Verification Outcome: ${result.authenticityAssessment.verificationStatus || result.authenticityAssessment.classification}`,
        14,
        y
      );
      y += 6;
      doc.setFontSize(9);
      const reasonLines = doc.splitTextToSize(String(result.authenticityAssessment.reason || ''), 180);
      doc.text(reasonLines, 14, y);
      y += reasonLines.length * 4.5 + 3;
    }

    if (result.verificationBreakdown) {
      ensurePageSpace(24);
      doc.setFontSize(11);
      doc.text('6-Factor Verification Breakdown:', 14, y);
      y += 6;
      doc.setFontSize(9);
      [
        `Identifier Validity: ${result.verificationBreakdown.identifierValidity}`,
        `Item Identification: ${result.verificationBreakdown.itemIdentification}`,
        `Source Verification: ${result.verificationBreakdown.sourceVerification}`,
        `Authenticity Assessment: ${result.verificationBreakdown.authenticityAssessment}`,
        `Observed Risk: ${result.verificationBreakdown.observedRisk}`,
        `Evidence Completeness: ${result.verificationBreakdown.evidenceCompleteness} (${result.verificationBreakdown.evidenceCompletenessPercent ?? 0}%)`,
      ].forEach((row) => {
        ensurePageSpace(6);
        doc.text(`- ${row}`, 14, y);
        y += 5;
      });
      y += 2;
    }

    if (result.utilityBillDetails) {
      const b = result.utilityBillDetails;
      ensurePageSpace(28);
      doc.setFontSize(11);
      doc.text('Utility Bill Verification Summary:', 14, y);
      y += 6;
      doc.setFontSize(9);
      [
        `Utility Provider: ${b.providerName} (${b.utilityType})`,
        `Reference No: ${b.referenceNumber} | Consumer ID: ${b.consumerNumber} | Meter: ${b.meterNumber}`,
        `Billing Month: ${b.billingMonth} | Units: ${b.unitsConsumed} | Due Date: ${b.dueDate}`,
        `Within Due Date: ${b.payableWithinDueDate} | After Due Date: ${b.payableAfterDueDate}`,
      ].forEach((row) => {
        ensurePageSpace(6);
        const lines = doc.splitTextToSize(`- ${row}`, 180);
        doc.text(lines, 14, y);
        y += lines.length * 4.8;
      });
      y += 3;
    } else if (result.productDetails) {
      const p = result.productDetails;
      ensurePageSpace(24);
      doc.setFontSize(11);
      doc.text('Retrieved Item / Product Record:', 14, y);
      y += 6;
      doc.setFontSize(9);
      [
        `Name: ${p.productName} | Brand: ${p.brandName}`,
        `Category: ${p.productCategory} | Barcode (${p.barcodeFormat || 'N/A'}): ${p.barcode || 'Not Available'}`,
        `Data Source: ${p.matchedProvider || 'None matched'} | Status: ${p.statusLabel || 'N/A'}`,
      ].forEach((row) => {
        ensurePageSpace(6);
        const lines = doc.splitTextToSize(`- ${row}`, 180);
        doc.text(lines, 14, y);
        y += lines.length * 4.8;
      });
      y += 3;
    }

    ensurePageSpace(14);
    doc.setFontSize(12);
    doc.text('Detected Risk Factors & Evidence:', 14, y);
    y += 7;
    doc.setFontSize(9.5);
    (result.riskFactors || []).slice(0, 12).forEach((f, idx) => {
      const lines = doc.splitTextToSize(`${idx + 1}. [${f.severity.toUpperCase()}] ${f.title}: ${f.evidence}`, 180);
      ensurePageSpace(lines.length * 5 + 3);
      doc.text(lines, 14, y);
      y += lines.length * 5 + 2;
    });

    y += 4;
    ensurePageSpace(16);
    doc.setFontSize(12);
    doc.text('Recommended Actions:', 14, y);
    y += 7;
    doc.setFontSize(9.5);
    (result.recommendedActions || []).forEach((act) => {
      const lines = doc.splitTextToSize(`- ${act}`, 180);
      ensurePageSpace(lines.length * 5 + 2);
      doc.text(lines, 14, y);
      y += lines.length * 5 + 1;
    });

    if (result.limitations?.length) {
      y += 4;
      ensurePageSpace(14);
      doc.setFontSize(11);
      doc.text('Verification Limitations & Disclaimers:', 14, y);
      y += 6;
      doc.setFontSize(9);
      result.limitations.forEach((lim) => {
        const lines = doc.splitTextToSize(`- ${lim}`, 180);
        ensurePageSpace(lines.length * 4.8 + 2);
        doc.text(lines, 14, y);
        y += lines.length * 4.8 + 1;
      });
    }

    doc.save(`ai-website-detector-report-${scan._id}.pdf`);
    toast.success('PDF report downloaded');
  };

  const handleBackendExport = async (format) => {
    try {
      const res = await apiClient.get(`/scans/${scan._id}/export?format=${format}`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ai-website-detector-report-${scan._id}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`${format.toUpperCase()} report downloaded`);
    } catch (err) {
      toast.error(extractErrorMessage(err, `Failed to export ${format.toUpperCase()} report.`));
    }
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      const res = await apiClient.post(`/scans/${scan._id}/share`);
      const token = res.data?.data?.shareToken;
      const url = `${window.location.origin}/shared/${token}`;
      setShareUrl(url);
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        toast.success('Secure share link copied to clipboard');
      }
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not generate share link'));
    } finally {
      setSharing(false);
    }
  };

  const handleFavorite = async () => {
    try {
      const res = await apiClient.patch(`/scans/${scan._id}/favorite`);
      if (onFavoriteToggled) onFavoriteToggled(res.data?.data?.scan);
      toast.success(res.data?.data?.scan?.isFavorite ? 'Added to favorites' : 'Removed from favorites');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="surface-card p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
            <Cpu className="w-4 h-4" />
            <span>AI Website Detector — {scan.scanType} Report</span>
          </div>
          <h3 className="text-lg font-bold break-all">{scan.target}</h3>
          <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <span>Scanned: {new Date(scan.createdAt).toLocaleString()}</span>
            {result.modelVersion && <span className="font-mono px-2 py-0.5 rounded bg-purple-500/15 text-purple-300">Model: {result.modelVersion}</span>}
            {result.confidence !== null && result.confidence !== undefined && (
              <span className="font-mono px-2 py-0.5 rounded bg-blue-500/15 text-blue-300">
                Model Certainty: {(result.confidence * 100).toFixed(1)}%
              </span>
            )}
            {typeof (result.rawDetails?.mlMaliciousProbability ?? result.rawDetails?.mlScamProbability) === 'number' && (
              <span className="font-mono px-2 py-0.5 rounded bg-slate-500/15 text-slate-300">
                ML Threat Prob: {((result.rawDetails?.mlMaliciousProbability ?? result.rawDetails?.mlScamProbability) * 100).toFixed(1)}%
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleFavorite}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Star className={`w-3.5 h-3.5 ${scan.isFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
            {scan.isFavorite ? 'Saved' : 'Save'}
          </button>
          <button
            type="button"
            onClick={handleShare}
            disabled={sharing}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Share2 className="w-3.5 h-3.5" /> Share
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={() => handleBackendExport('csv')}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => handleBackendExport('json')}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Download className="w-3.5 h-3.5" /> JSON
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {shareUrl && (
        <div className="text-xs p-3 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-between gap-2">
          <span className="truncate font-mono">{shareUrl}</span>
          <span className="text-cyan-400 font-semibold shrink-0">Share link ready</span>
        </div>
      )}

      {/* Score Bar */}
      <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <div className="text-xs uppercase tracking-wider flex flex-wrap items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <span>Explainable Risk Score</span>
              {result.classification?.label && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 normal-case">
                  {result.classification.label}
                </span>
              )}
            </div>
            <div className="text-3xl font-extrabold font-mono mt-0.5">
              {score !== null && score !== undefined ? `${score}/100` : 'Verification Incomplete'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(result.authenticityAssessment?.verificationStatus || result.authenticityAssessment?.classification) && (
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold border ${
                  AUTH_BADGE_COLORS[result.authenticityAssessment.badgeColor] || AUTH_BADGE_COLORS.yellow
                }`}
              >
                {result.authenticityAssessment.verificationStatus || result.authenticityAssessment.classification}
              </span>
            )}
            <RiskBadge category={result.riskCategory} score={score} />
          </div>
        </div>
        {(score === null || score === undefined || result.riskCategory === 'Inconclusive') && (
          <div className="mb-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
            <strong>Verification Incomplete — Insufficient Evidence:</strong> A numeric risk score is withheld instead of showing 0/100 because authoritative catalog or bill evidence was not sufficient to confirm safety or authenticity.
          </div>
        )}
        {result.authenticityAssessment?.reason && (
          <div className="text-xs mb-3" style={{ color: 'var(--text-secondary)' }}>
            <strong>Verification Assessment:</strong> {result.authenticityAssessment.reason}
          </div>
        )}
        {result.verificationBreakdown && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3 text-[11px]">
            {[
              ['Identifier Validity', result.verificationBreakdown.identifierValidity],
              ['Item Identification', result.verificationBreakdown.itemIdentification],
              ['Source Verification', result.verificationBreakdown.sourceVerification],
              ['Authenticity', result.verificationBreakdown.authenticityAssessment],
              ['Observed Risk', result.verificationBreakdown.observedRisk],
              [
                'Evidence Completeness',
                `${result.verificationBreakdown.evidenceCompleteness} (${result.verificationBreakdown.evidenceCompletenessPercent ?? 0}%)`,
              ],
            ].map(([lbl, val]) => (
              <div key={lbl} className="p-2 rounded-lg border" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-midnight)' }}>
                <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>{lbl}</div>
                <div className="font-semibold truncate mt-0.5" title={String(val)}>{val}</div>
              </div>
            ))}
          </div>
        )}
        <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
          <div
            className={`h-full transition-all duration-500 ${bar}`}
            style={{ width: `${score !== null && score !== undefined ? Math.max(4, score) : 0}%` }}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          <span>Methods: {(result.detectionMethods || []).join(', ') || 'Heuristic'}</span>
          <span>•</span>
          <span>Sources: {(result.dataSources || []).join(', ') || 'Local inspection'}</span>
        </div>
      </div>

      {/* Website Verdict & Public Technology Profile */}
      {(result.rawDetails?.verdictSummary || result.rawDetails?.websiteProfile) && (
        <div className="p-4 rounded-xl border space-y-4 text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
          {result.rawDetails?.verdictSummary && (
            <div className="space-y-2 border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-cyan-400 uppercase tracking-wider">Plain-English Security Verdict &amp; Conclusion</div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  {result.rawDetails.verdictSummary.verdict}
                </span>
              </div>
              <p style={{ color: 'var(--text-secondary)' }}>
                <strong className="text-slate-200">What the Score Means:</strong> {result.rawDetails.verdictSummary.scoreExplanation}
              </p>
              <p style={{ color: 'var(--text-secondary)' }}>
                <strong className="text-slate-200">Potential Risks / Harms:</strong> {result.rawDetails.verdictSummary.potentialHarms}
              </p>
              <p style={{ color: 'var(--text-secondary)' }}>
                <strong className="text-slate-200">Conclusion:</strong> {result.rawDetails.verdictSummary.conclusion}
              </p>
            </div>
          )}

          {result.rawDetails?.websiteProfile && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-purple-400 uppercase tracking-wider">Website Purpose &amp; Public Technology Profile</div>
                <span className="text-[11px] px-2 py-0.5 rounded bg-purple-500/15 text-purple-300">
                  {result.rawDetails.websiteProfile.websiteCategory?.value || 'Website'} ({result.rawDetails.websiteProfile.websiteCategory?.status || 'Probable'})
                </span>
              </div>
              {result.rawDetails.websiteProfile.apparentPurpose && (
                <div style={{ color: 'var(--text-secondary)' }}>
                  <strong className="text-slate-200">Apparent Purpose ({result.rawDetails.websiteProfile.apparentPurpose.status}):</strong>{' '}
                  {result.rawDetails.websiteProfile.apparentPurpose.summary}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                {[
                  ['CMS / Builder', result.rawDetails.websiteProfile.cmsOrBuilder],
                  ['Frontend Tech', result.rawDetails.websiteProfile.frontendTech],
                  ['Backend / Server', result.rawDetails.websiteProfile.backendIndicators],
                  ['CDN / Hosting', result.rawDetails.websiteProfile.cdnAndHosting],
                ].map(([title, item]) => (
                  <div key={title} className="p-2.5 rounded-lg border space-y-1" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-midnight)' }}>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: 'var(--text-secondary)' }}>{title}</span>
                      <span className="text-[10px] font-mono text-cyan-300">{item?.status || 'Unable to Verify'}</span>
                    </div>
                    <div className="font-semibold text-slate-200">{item?.detected?.length ? item.detected.join(', ') : 'None publicly identified'}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Risk Factors */}
      <div>
        <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-cyan-400" />
          Evidence & Risk Factors ({result.riskFactors?.length || 0})
        </h4>
        {!result.riskFactors?.length ? (
          <div className="p-4 rounded-xl border text-sm" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
            No risk factors triggered from available evidence. Note: missing evidence does not prove safety.
          </div>
        ) : (
          <div className="space-y-2.5">
            {result.riskFactors.map((f, idx) => (
              <div
                key={`${f.code}-${idx}`}
                className="p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                        f.severity === 'critical' || f.severity === 'high'
                          ? 'bg-red-500/20 text-red-400'
                          : f.severity === 'medium'
                            ? 'bg-amber-500/20 text-amber-400'
                            : 'bg-cyan-500/20 text-cyan-400'
                      }`}
                    >
                      {f.severity}
                    </span>
                    <span className="font-semibold text-sm">{f.title}</span>
                  </div>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {f.evidence}
                  </p>
                </div>
                <div className="text-xs font-mono shrink-0 text-right" style={{ color: 'var(--text-secondary)' }}>
                  <div>+{f.weight} risk</div>
                  <div className="text-[10px]">{f.source}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recommended Actions & Limitations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl border" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
          <h5 className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-2 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Recommended Actions
          </h5>
          <ul className="space-y-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
            {(result.recommendedActions || []).map((act, i) => (
              <li key={i}>• {act}</li>
            ))}
          </ul>
        </div>

        <div className="p-4 rounded-xl border space-y-2.5" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
          <h5 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <Info className="w-4 h-4" /> Analysis Limitations & Provider Status
          </h5>
          {result.providerStatuses && Object.keys(result.providerStatuses).length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
              {Object.entries(result.providerStatuses).map(([prov, st]) => {
                const statusStr = typeof st === 'string' ? st : st?.status || 'unknown';
                const label = statusStr === 'not_found' ? 'not listed' : statusStr;
                return (
                  <span key={prov} className="px-2 py-0.5 rounded border" style={{ borderColor: 'var(--border-subtle)' }}>
                    {prov}: {label}
                  </span>
                );
              })}
            </div>
          )}
          <ul className="space-y-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
            {(result.limitations || []).map((lim, i) => (
              <li key={i}>• {lim}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Additional Evidence-Based Verification Cards */}
      {(result.productDetails || result.utilityBillDetails || result.aiInsights || result.ocrExtracted?.hasText || result.qrVerification || result.barcodeVerification || result.manufacturerVerification || result.evidenceMetadata?.length > 0 || result.imageComparison) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {result.utilityBillDetails && (
            <div className="p-4 rounded-xl border space-y-2 text-xs md:col-span-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-cyan-400 uppercase tracking-wider">Utility Bill Verification &amp; Field Extraction</div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/20 text-cyan-300">
                  {result.utilityBillDetails.providerKey || result.utilityBillDetails.utilityType}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
                <div><strong>Provider:</strong> {result.utilityBillDetails.providerName}</div>
                <div><strong>Bill Type:</strong> {result.utilityBillDetails.utilityType}</div>
                <div><strong>Reference No:</strong> <span className="font-mono">{result.utilityBillDetails.referenceNumber}</span></div>
                <div><strong>Consumer ID:</strong> <span className="font-mono">{result.utilityBillDetails.consumerNumber}</span></div>
                <div><strong>Meter No:</strong> <span className="font-mono">{result.utilityBillDetails.meterNumber}</span></div>
                <div><strong>Billing Month:</strong> {result.utilityBillDetails.billingMonth}</div>
                <div><strong>Units Consumed:</strong> {result.utilityBillDetails.unitsConsumed}</div>
                <div><strong>Due Date:</strong> {result.utilityBillDetails.dueDate}</div>
                <div><strong>Payable Within Due Date:</strong> {result.utilityBillDetails.payableWithinDueDate}</div>
                <div><strong>Payable After Due Date:</strong> {result.utilityBillDetails.payableAfterDueDate}</div>
              </div>
              {result.utilityBillDetails.officialPortal && (
                <div className="text-[11px]">
                  <strong>Official Verification Portal:</strong>{' '}
                  <a href={result.utilityBillDetails.officialPortal} target="_blank" rel="noreferrer" className="text-cyan-400 hover:underline">
                    {result.utilityBillDetails.officialPortal}
                  </a>
                </div>
              )}
              {result.utilityBillDetails.verificationSummary && (
                <div className="text-[11px] pt-1 border-t" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                  {result.utilityBillDetails.verificationSummary}
                </div>
              )}
            </div>
          )}

          {result.productDetails && (
            <div className="p-4 rounded-xl border space-y-2 text-xs md:col-span-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-emerald-400 uppercase tracking-wider">Retrieved Product Catalog &amp; Verification Record</div>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${result.productDetails.found ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                  {result.productDetails.statusLabel || (result.productDetails.found ? 'Product Record Found' : 'Product not found')}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                {result.productDetails.imageUrl ? (
                  <img
                    src={result.productDetails.imageUrl}
                    alt={result.productDetails.productName || 'Retrieved product'}
                    className="w-28 h-28 object-contain rounded-xl border bg-white/95 p-1 shrink-0"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                ) : (
                  <div
                    className="w-28 h-28 rounded-xl border flex items-center justify-center text-center px-2 text-[11px] font-medium shrink-0"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                  >
                    Product Image Unavailable
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 flex-1 min-w-0">
                  <div><strong>Product Name:</strong> {result.productDetails.productName || 'Not available from source'}</div>
                  <div><strong>Brand:</strong> {result.productDetails.brandName || 'Not available from source'}</div>
                  <div><strong>Manufacturer:</strong> {result.productDetails.manufacturerName || 'Not available from source'}</div>
                  <div><strong>Category:</strong> {result.productDetails.productCategory || 'Not available from source'}</div>
                  <div><strong>Model / SKU:</strong> {result.productDetails.modelNumber || 'Not available from source'}</div>
                  <div><strong>Variant / Size:</strong> {result.productDetails.variant || result.productDetails.packageQuantity || 'Not available from source'}</div>
                  {result.productDetails.barcode && (
                    <div><strong>Barcode ({result.productDetails.barcodeFormat || 'ID'}):</strong> <span className="font-mono">{result.productDetails.barcode}</span></div>
                  )}
                  <div><strong>Country of Origin:</strong> {result.productDetails.countryOfManufacture || 'Not available from source'}</div>
                  {result.productDetails.ingredients && result.productDetails.ingredients !== 'Not available from source' && (
                    <div className="sm:col-span-2"><strong>Ingredients:</strong> {result.productDetails.ingredients}</div>
                  )}
                  {result.productDetails.allergens?.length > 0 && (
                    <div className="sm:col-span-2 text-amber-300"><strong>Allergens:</strong> {result.productDetails.allergens.join(', ')}</div>
                  )}
                  {result.productDetails.nutritionalInfo && (
                    <div className="sm:col-span-2">
                      <strong>Nutrition /100g:</strong>{' '}
                      {[
                        result.productDetails.nutritionalInfo.energyKcal100g != null && `${result.productDetails.nutritionalInfo.energyKcal100g} kcal`,
                        result.productDetails.nutritionalInfo.fat100g != null && `Fat ${result.productDetails.nutritionalInfo.fat100g}g`,
                        result.productDetails.nutritionalInfo.sugars100g != null && `Sugars ${result.productDetails.nutritionalInfo.sugars100g}g`,
                        result.productDetails.nutritionalInfo.proteins100g != null && `Protein ${result.productDetails.nutritionalInfo.proteins100g}g`,
                        result.productDetails.nutritionalInfo.nutriscoreGrade && `Nutri-Score ${result.productDetails.nutritionalInfo.nutriscoreGrade}`,
                      ].filter(Boolean).join(' • ') || 'Not available from source'}
                    </div>
                  )}
                  {(result.productDetails.manufacturingDate || result.productDetails.expiryDate || result.productDetails.batchNumber || result.productDetails.serialNumber || result.productDetails.gtin || result.productDetails.sscc || result.productDetails.netWeightKg !== null) && (
                    <div className="sm:col-span-2 font-mono text-[11px] space-y-1">
                      <div>
                        {[
                          result.productDetails.gtin && `GTIN: ${result.productDetails.gtin}`,
                          result.productDetails.sscc && `SSCC: ${result.productDetails.sscc}`,
                          result.productDetails.manufacturingDate && `MFG: ${result.productDetails.manufacturingDate}`,
                          result.productDetails.expiryDate && `EXP: ${result.productDetails.expiryDate}${result.productDetails.isExpired ? ' (EXPIRED)' : ''}`,
                          result.productDetails.batchNumber && `Batch: ${result.productDetails.batchNumber}`,
                          result.productDetails.serialNumber && `S/N: ${result.productDetails.serialNumber}`,
                          result.productDetails.netWeightKg != null && `Net Weight: ${result.productDetails.netWeightKg} kg`,
                        ].filter(Boolean).join(' • ')}
                      </div>
                      {result.productDetails.gs1ApplicationIdentifiers && (
                        <div className="text-[10px] text-cyan-300">
                          GS1 Encoded Application Identifiers (encoded barcode data only, not verified by manufacturer):{' '}
                          {Object.entries(result.productDetails.gs1ApplicationIdentifiers).map(([ai, v]) => `(${ai}) ${v}`).join(' ')}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="sm:col-span-2 break-all"><strong>Description:</strong> {result.productDetails.description || 'Not available from source'}</div>
                  {(result.productDetails.authors || result.productDetails.publisher || result.productDetails.isbn13) && (
                    <div className="sm:col-span-2">
                      <strong>Book Metadata:</strong>{' '}
                      {[
                        result.productDetails.authors && `Author(s): ${result.productDetails.authors}`,
                        result.productDetails.publisher && `Publisher: ${result.productDetails.publisher}`,
                        result.productDetails.publishedDate && `Published: ${result.productDetails.publishedDate}`,
                        result.productDetails.isbn13 && `ISBN-13: ${result.productDetails.isbn13}`,
                      ].filter(Boolean).join(' • ')}
                    </div>
                  )}
                  {result.productDetails.queryHintMatch && (
                    <div className="sm:col-span-2 p-2 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-200 text-[11px]">
                      <strong>OCR/Text Query Hint (Unverified Exact Barcode):</strong> {result.productDetails.queryHintMatch.productName} ({result.productDetails.queryHintMatch.brandName}) via {result.productDetails.queryHintMatch.matchedProvider}.
                    </div>
                  )}
                  <div><strong>Company Website:</strong> {result.productDetails.officialWebsite || 'Not available from source'}</div>
                  <div><strong>Data Source:</strong> {result.productDetails.matchedProvider || 'None matched'}</div>
                </div>
              </div>
              {result.productDetails.referenceImages && Object.values(result.productDetails.referenceImages).filter(Boolean).length > 1 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {Object.entries(result.productDetails.referenceImages)
                    .filter(([, url]) => Boolean(url))
                    .map(([label, url]) => (
                      <div key={label} className="text-center">
                        <img src={url} alt={label} className="w-14 h-14 object-contain rounded border bg-white/95 p-0.5" style={{ borderColor: 'var(--border-subtle)' }} />
                        <div className="text-[10px] capitalize mt-0.5" style={{ color: 'var(--text-secondary)' }}>{label}</div>
                      </div>
                    ))}
                </div>
              )}
              {result.productDetails.specifications && Object.keys(result.productDetails.specifications).length > 0 && (
                <div className="pt-1 border-t text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                  <strong>Specifications:</strong>{' '}
                  {Object.entries(result.productDetails.specifications)
                    .filter(([, v]) => v)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' • ')}
                </div>
              )}
              <div className="pt-1 border-t text-[11px]" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                <strong>Reference Market Pricing:</strong>{' '}
                {result.productDetails.pricing
                  ? `${result.productDetails.pricing.currency} ${result.productDetails.pricing.observedLowest ?? 'N/A'} – ${result.productDetails.pricing.observedHighest ?? 'N/A'}${
                      result.productDetails.pricing.observedLowestPkr
                        ? ` (≈ PKR ${result.productDetails.pricing.observedLowestPkr.toLocaleString()}${
                            result.productDetails.pricing.observedHighestPkr ? ` – ${result.productDetails.pricing.observedHighestPkr.toLocaleString()}` : ''
                          })`
                        : ''
                    } (${result.productDetails.pricing.scope || 'Reference'})`
                  : result.productDetails.pricingStatus || 'External provider or retailer price unavailable'}
              </div>
              {result.productDetails.sourcesTried?.length > 0 && (
                <div className="text-[10px] font-mono" style={{ color: 'var(--text-secondary)' }}>
                  Providers checked: {result.productDetails.sourcesTried.map((s) => `${s.provider}:${s.status}`).join(' | ')}
                  {result.productDetails.retrievedAt ? ` • Retrieved ${new Date(result.productDetails.retrievedAt).toLocaleString()}` : ''}
                </div>
              )}
            </div>
          )}

          {result.aiInsights && !result.aiInsights.available && (
            <div className="p-3.5 rounded-xl border text-xs md:col-span-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="font-bold text-amber-400 uppercase tracking-wider mb-1">
                Deterministic Rule-Based Assessment Only (Gemini AI {result.aiInsights.status === 'rate_limited' ? 'Rate-Limited' : 'Unavailable'})
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>
                {result.aiInsights.reason || 'Gemini AI explanation did not run; all findings above come strictly from deterministic checks and retrieved public sources.'}
              </div>
            </div>
          )}

          {result.aiInsights?.available && (
            <div className="p-4 rounded-xl border space-y-2.5 text-xs md:col-span-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-purple-400 uppercase tracking-wider">
                  AI-Generated Intelligence &amp; Benefits/Disadvantages ({result.aiInsights.model || 'Gemini AI'})
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-purple-500/20 text-purple-300">
                  AI Explanation Only — Distinct From Database Facts
                </span>
              </div>
              {result.aiInsights.summary && <p className="text-xs leading-relaxed">{result.aiInsights.summary}</p>}
              {result.aiInsights.productBenefitsAndDisadvantages && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div className="p-3 rounded-lg border" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="font-semibold text-emerald-400 mb-1">Product Benefits &amp; Advantages</div>
                    <ul className="space-y-1" style={{ color: 'var(--text-secondary)' }}>
                      {(result.aiInsights.productBenefitsAndDisadvantages.benefits || []).map((b, i) => (
                        <li key={i}>• {b}</li>
                      ))}
                      {(!result.aiInsights.productBenefitsAndDisadvantages.benefits?.length) && <li>• Not specified in retrieved catalog record.</li>}
                    </ul>
                  </div>
                  <div className="p-3 rounded-lg border" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="font-semibold text-amber-400 mb-1">Disadvantages &amp; Safety Considerations</div>
                    <ul className="space-y-1" style={{ color: 'var(--text-secondary)' }}>
                      {[
                        ...(result.aiInsights.productBenefitsAndDisadvantages.disadvantages || []),
                        ...(result.aiInsights.productBenefitsAndDisadvantages.safetyConsiderations || []),
                        ...(result.aiInsights.productBenefitsAndDisadvantages.warnings || []),
                      ].map((d, i) => (
                        <li key={i}>• {d}</li>
                      ))}
                      {result.aiInsights.productBenefitsAndDisadvantages.potentialSideEffects && (
                        <li>• Side Effects / Allergens: {result.aiInsights.productBenefitsAndDisadvantages.potentialSideEffects}</li>
                      )}
                    </ul>
                  </div>
                  <div className="md:col-span-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    <strong>Intended Usage:</strong> {result.aiInsights.productBenefitsAndDisadvantages.intendedUsage} •{' '}
                    <strong>Usage Limitations:</strong> {result.aiInsights.productBenefitsAndDisadvantages.usageLimitations}
                    {result.aiInsights.productBenefitsAndDisadvantages.packagingNotes ? ` • Packaging Notes: ${result.aiInsights.productBenefitsAndDisadvantages.packagingNotes}` : ''}
                  </div>
                </div>
              )}
              {(result.aiInsights.keyRiskReasons?.length > 0 || result.aiInsights.recommendedSteps?.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  {result.aiInsights.keyRiskReasons?.length > 0 && (
                    <div>
                      <div className="font-semibold text-cyan-400 mb-1">Key Risk Reasoning</div>
                      <ul className="space-y-1" style={{ color: 'var(--text-secondary)' }}>
                        {result.aiInsights.keyRiskReasons.map((r, i) => <li key={i}>• {r}</li>)}
                      </ul>
                    </div>
                  )}
                  {result.aiInsights.recommendedSteps?.length > 0 && (
                    <div>
                      <div className="font-semibold text-emerald-400 mb-1">AI Suggested Precautions</div>
                      <ul className="space-y-1" style={{ color: 'var(--text-secondary)' }}>
                        {result.aiInsights.recommendedSteps.map((r, i) => <li key={i}>• {r}</li>)}
                      </ul>
                    </div>
                  )}
                </div>
              )}
              {result.aiInsights.attributionNote && (
                <div className="text-[10px] italic" style={{ color: 'var(--text-secondary)' }}>{result.aiInsights.attributionNote}</div>
              )}
            </div>
          )}

          {result.qrVerification && (
            <div className="p-4 rounded-xl border space-y-1.5 text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="font-bold text-cyan-400 uppercase tracking-wider">QR Verification Details</div>
              <div><strong>Type:</strong> {result.qrVerification.qrContentType}</div>
              <div className="break-all"><strong>Content:</strong> <span className="font-mono">{result.qrVerification.decodedPayload}</span></div>
              {result.qrVerification.destinationDomain && <div><strong>Domain:</strong> {result.qrVerification.destinationDomain}</div>}
              {result.qrVerification.finalDestination && <div className="break-all"><strong>Final Destination:</strong> {result.qrVerification.finalDestination}</div>}
              <div><strong>Official Domain Match:</strong> {result.qrVerification.officialDomainMatch}</div>
              <div><strong>Token / Clone Check:</strong> {result.qrVerification.clonedRiskSignal}</div>
              {result.qrVerification.extractedIdentifiers && (result.qrVerification.extractedIdentifiers.gtin || result.qrVerification.extractedIdentifiers.serialNumber || result.qrVerification.extractedIdentifiers.batchNumber) && (
                <div>
                  <strong>Extracted IDs:</strong>{' '}
                  {[
                    result.qrVerification.extractedIdentifiers.gtin && `GTIN ${result.qrVerification.extractedIdentifiers.gtin}`,
                    result.qrVerification.extractedIdentifiers.serialNumber && `S/N ${result.qrVerification.extractedIdentifiers.serialNumber}`,
                    result.qrVerification.extractedIdentifiers.batchNumber && `Batch ${result.qrVerification.extractedIdentifiers.batchNumber}`,
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
              )}
            </div>
          )}

          {result.barcodeVerification && (
            <div className="p-4 rounded-xl border space-y-1.5 text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="font-bold text-purple-400 uppercase tracking-wider">Barcode Intelligence</div>
              <div><strong>Format:</strong> {result.barcodeVerification.validation?.format} ({result.barcodeVerification.validation?.valid ? 'Checksum Valid' : 'Invalid'})</div>
              <div className="font-mono"><strong>Normalized Identifier:</strong> {result.barcodeVerification.validation?.normalizedCode}</div>
              {result.barcodeVerification.gs1Parsed?.isGs1 && (
                <div className="p-2 rounded-lg border text-[11px] font-mono space-y-0.5" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="text-cyan-300 font-semibold">GS1 Encoded Fields (Decoded Only — Not Manufacturer Verified):</div>
                  <div>
                    {[
                      result.barcodeVerification.gs1Parsed.gtin && `AI 01 GTIN: ${result.barcodeVerification.gs1Parsed.gtin}`,
                      result.barcodeVerification.gs1Parsed.expiryDate && `AI 17 Expiry: ${result.barcodeVerification.gs1Parsed.expiryDate}`,
                      result.barcodeVerification.gs1Parsed.batchNumber && `AI 10 Batch: ${result.barcodeVerification.gs1Parsed.batchNumber}`,
                      result.barcodeVerification.gs1Parsed.serialNumber && `AI 21 Serial: ${result.barcodeVerification.gs1Parsed.serialNumber}`,
                    ].filter(Boolean).join(' • ')}
                  </div>
                </div>
              )}
              {result.barcodeVerification.registry?.found ? (
                <div><strong>Registry Match:</strong> {result.barcodeVerification.registry.title} ({result.barcodeVerification.registry.brand || 'Unlisted brand'})</div>
              ) : (
                <div style={{ color: 'var(--text-secondary)' }}>
                  Registry ({result.barcodeVerification.registryStatus || 'checked'}): {result.barcodeVerification.registryReason || 'Product not found in queried public databases'}
                </div>
              )}
              {result.barcodeVerification.registry?.sourcesTried?.length > 0 && (
                <div className="text-[10px] font-mono" style={{ color: 'var(--text-secondary)' }}>
                  Lookup candidates &amp; sources: {result.barcodeVerification.registry.sourcesTried.map((s) => `${s.provider}[${s.codeQueried || 'id'}]:${s.status}`).join(' | ')}
                </div>
              )}
            </div>
          )}

          {result.manufacturerVerification && (
            <div className="p-4 rounded-xl border space-y-1.5 text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="font-bold text-blue-400 uppercase tracking-wider">Brand &amp; Manufacturer Reference</div>
              <div><strong>Claimed Brand:</strong> {result.manufacturerVerification.claimedBrand || 'Not provided'}</div>
              {result.manufacturerVerification.officialName && <div><strong>Official Company:</strong> {result.manufacturerVerification.officialName}</div>}
              <div><strong>Authoritative Domains:</strong> {result.manufacturerVerification.officialDomains?.join(', ') || 'Manufacturer verification unavailable'}</div>
              {result.manufacturerVerification.publicAddress && <div><strong>Public Address:</strong> {result.manufacturerVerification.publicAddress}</div>}
              {result.manufacturerVerification.verificationPortalHint && (
                <div style={{ color: 'var(--text-secondary)' }}>{result.manufacturerVerification.verificationPortalHint}</div>
              )}
            </div>
          )}

          {result.ocrExtracted?.hasText && (
            <div className="p-4 rounded-xl border space-y-1.5 text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="font-bold text-emerald-400 uppercase tracking-wider">OCR Extracted Entities</div>
              {result.ocrExtracted.brandsDetected?.length > 0 && <div><strong>Brands:</strong> {result.ocrExtracted.brandsDetected.join(', ')}</div>}
              {result.ocrExtracted.modelNumbers?.length > 0 && <div><strong>Models:</strong> {result.ocrExtracted.modelNumbers.join(', ')}</div>}
              {result.ocrExtracted.serialNumbers?.length > 0 && <div><strong>Serials:</strong> {result.ocrExtracted.serialNumbers.join(', ')}</div>}
              {result.ocrExtracted.prices?.length > 0 && <div><strong>Prices:</strong> {result.ocrExtracted.prices.join(', ')}</div>}
              {result.ocrExtracted.urls?.length > 0 && <div className="break-all"><strong>Visible URLs:</strong> {result.ocrExtracted.urls.join(', ')}</div>}
            </div>
          )}

          {result.evidenceMetadata?.length > 0 && (
            <div className="p-4 rounded-xl border space-y-1.5 text-xs md:col-span-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
              <div className="font-bold text-cyan-400 uppercase tracking-wider">Submitted Photographic &amp; File Evidence ({result.evidenceMetadata.length})</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {result.evidenceMetadata.map((ev, i) => (
                  <div key={i} className="p-2.5 rounded-lg border text-[11px]" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="font-semibold">{ev.category}: {ev.fileName}</div>
                    <div className="font-mono" style={{ color: 'var(--text-secondary)' }}>
                      {ev.dimensions ? `${ev.dimensions.width}x${ev.dimensions.height} • ` : ''}
                      pHash: {ev.phash || 'N/A'} • ELA: {ev.elaMean ?? 'N/A'}
                    </div>
                  </div>
                ))}
              </div>
              {result.imageComparison?.pairs?.length > 0 && (
                <div className="pt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Image Similarity Comparison: {result.imageComparison.pairs.map((p) => `${p.fileA} vs ${p.fileB}: ${(p.similarityScore * 100).toFixed(1)}%`).join(' | ')}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {(result.rawDetails?.redirectChain?.length > 0 || result.rawDetails?.htmlAnalysis?.inspected || isWebScan) && (
        <div className="p-4 rounded-xl border space-y-3 text-xs" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-cyan-400 uppercase tracking-wider">Web Infrastructure, Redirects &amp; Historical Intelligence</span>
            {isWebScan && (
              <button
                type="button"
                onClick={handleLoadHistoryIntel}
                disabled={histLoading}
                className="px-3 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800/40 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <History className="w-3.5 h-3.5 text-purple-400" />
                {histLoading ? 'Loading History...' : historyIntel ? 'Refresh History' : 'Load Domain History'}
              </button>
            )}
          </div>

          {result.rawDetails?.redirectChain?.length > 0 && (
            <div className="space-y-1">
              <div className="font-semibold">Redirect Chain ({result.rawDetails.redirectChain.length} hop(s))</div>
              <div className="font-mono text-[11px] space-y-1 break-all" style={{ color: 'var(--text-secondary)' }}>
                {result.rawDetails.redirectChain.map((hop, idx) => (
                  <div key={idx}>
                    {idx + 1}. {hop.from || hop.url} &rarr; [{hop.status || '3xx'}] {hop.to || hop.location || ''}
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.rawDetails?.htmlAnalysis?.inspected && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <div>Password/Login Inputs: <strong className="text-slate-200">{result.rawDetails.htmlAnalysis.credentialInputCount ?? (result.rawDetails.htmlAnalysis.hasPasswordInput ? 1 : 0)}</strong></div>
              <div>Hidden Iframes: <strong className="text-slate-200">{result.rawDetails.htmlAnalysis.hiddenIframeCount ?? 0}</strong></div>
              <div>Obfuscated Scripts: <strong className="text-slate-200">{result.rawDetails.htmlAnalysis.suspiciousScriptPatterns ?? 0}</strong></div>
              <div>External Brand Clones: <strong className="text-slate-200">{result.rawDetails.htmlAnalysis.clonedBrandAssets?.length ?? 0}</strong></div>
            </div>
          )}

          {result.rawDetails?.visualComparison?.available && (
            <div className="p-3 rounded-lg border space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-purple-300">
                  Visual Clone &amp; Layout Similarity ({result.rawDetails.visualComparison.comparedAgainst?.brand})
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-500/20 text-purple-300">
                  {result.rawDetails.visualComparison.verdict}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                <div>Overall: <strong className="text-slate-200">{((result.rawDetails.visualComparison.metrics?.overallSimilarity || 0) * 100).toFixed(1)}%</strong></div>
                <div>Layout: <strong className="text-slate-200">{((result.rawDetails.visualComparison.metrics?.layoutSimilarity || 0) * 100).toFixed(1)}%</strong></div>
                <div>Logo Region: <strong className="text-slate-200">{((result.rawDetails.visualComparison.metrics?.logoRegionSimilarity || 0) * 100).toFixed(1)}%</strong></div>
                <div>Palette: <strong className="text-slate-200">{((result.rawDetails.visualComparison.metrics?.paletteSimilarity || 0) * 100).toFixed(1)}%</strong></div>
                <div>pHash: <strong className="text-slate-200">{((result.rawDetails.visualComparison.metrics?.phashSimilarity || 0) * 100).toFixed(1)}%</strong></div>
                <div>dHash: <strong className="text-slate-200">{((result.rawDetails.visualComparison.metrics?.dhashSimilarity || 0) * 100).toFixed(1)}%</strong></div>
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                {result.rawDetails.visualComparison.nonFraudDisclaimer}
              </div>
            </div>
          )}

          {historyIntel && (
            <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="font-semibold text-purple-300">
                Historical Timeline ({historyIntel.domain}) — Local Scans: {historyIntel.localHistoryCount} • Wayback Snapshots: {historyIntel.waybackArchive?.snapshotCount || 0} • CT Logs: {historyIntel.certificateLogs?.count || 0}
              </div>
              {historyIntel.timeline?.length > 0 && (
                <ul className="space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {historyIntel.timeline.slice(0, 8).map((ev, i) => (
                    <li key={i}>• [{ev.source}] {ev.date ? new Date(ev.date).toLocaleDateString() : 'Unknown'} — {ev.event}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* Technical Evidence Details */}
      <div>
        <button
          type="button"
          onClick={() => setShowRaw((v) => !v)}
          className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
        >
          {showRaw ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          {showRaw ? 'Hide Technical Evidence Payload' : 'Inspect Technical Evidence & Metadata'}
        </button>
        {showRaw && (
          <pre
            className="mt-3 p-4 rounded-xl text-xs font-mono overflow-x-auto max-h-96 border"
            style={{ backgroundColor: 'var(--bg-midnight)', borderColor: 'var(--border-subtle)' }}
          >
            {JSON.stringify(result.rawDetails, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
