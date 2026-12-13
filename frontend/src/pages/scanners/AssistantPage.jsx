import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bot, Send, Loader2, Shield, Paperclip } from 'lucide-react';
import apiClient, { extractErrorMessage } from '../../services/apiClient';
import ProofPhotoUpload from '../../components/evidence/ProofPhotoUpload';

const QUICK_PROMPTS = [
  'How do I tell if an HTTPS website is still a phishing site?',
  'Explain why a 85% discount on an electronics site could be a scam.',
  'Maine ghalti se apna OTP share kar diya, ab kya karoon? (Roman Urdu)',
  'What does SPF/DKIM/DMARC failure in an email mean?',
];

function renderInlineMarkdown(line) {
  const parts = String(line || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-slate-800/80 font-mono text-xs text-cyan-300">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderSafeMarkdown(text) {
  const lines = String(text || '').split(/\r?\n/);
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        if (/^###\s+/.test(line)) {
          return (
            <div key={i} className="text-xs font-bold uppercase tracking-wider text-cyan-400 pt-1">
              {renderInlineMarkdown(line.replace(/^###\s+/, ''))}
            </div>
          );
        }
        if (/^[-*]\s+/.test(line)) {
          return (
            <div key={i} className="pl-3 flex gap-1.5">
              <span>•</span>
              <span>{renderInlineMarkdown(line.replace(/^[-*]\s+/, ''))}</span>
            </div>
          );
        }
        return <div key={i}>{line ? renderInlineMarkdown(line) : '\u00A0'}</div>;
      })}
    </div>
  );
}

export default function AssistantPage() {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Assalam-o-Alaikum / Hello! I am the **AI Website Detector Security Assistant**. Ask me to explain any scan report, inspect an attached screenshot/product photo/QR/document, or guide you after a scam (English, Urdu, or Roman Urdu).',
      provider: 'system',
    },
  ]);
  const [input, setInput] = useState('');
  const [selectedScanId, setSelectedScanId] = useState('');
  const [sending, setSending] = useState(false);
  const [showAttach, setShowAttach] = useState(false);
  const [evidenceFiles, setEvidenceFiles] = useState([]);
  const [ocrText, setOcrText] = useState('');
  const [qrPayload, setQrPayload] = useState('');
  const [barcode, setBarcode] = useState('');

  const { data: historyData } = useQuery({
    queryKey: ['assistant-recent-scans'],
    queryFn: async () => {
      const res = await apiClient.get('/scans/history?limit=15');
      return res.data.data.items || [];
    },
  });

  const sendPrompt = async (promptText) => {
    const text = (promptText ?? input).trim();
    if ((!text && evidenceFiles.length === 0 && !ocrText.trim() && !qrPayload.trim() && !barcode.trim()) || sending) return;

    const userDisplay = text || `Analyze attached evidence (${evidenceFiles.map((f) => f.file.name).join(', ')})`;
    setMessages((prev) => [...prev, { role: 'user', text: userDisplay }]);
    if (!promptText) setInput('');
    setSending(true);

    try {
      let res;
      if (evidenceFiles.length > 0 || ocrText.trim() || qrPayload.trim() || barcode.trim()) {
        const fd = new FormData();
        fd.append('message', userDisplay);
        if (selectedScanId) fd.append('scanId', selectedScanId);
        if (ocrText.trim()) fd.append('ocrText', ocrText.trim());
        if (qrPayload.trim()) fd.append('qrPayload', qrPayload.trim());
        if (barcode.trim()) fd.append('barcode', barcode.trim());
        evidenceFiles.forEach((x) => fd.append('evidenceFiles', x.file));
        res = await apiClient.post('/assistant/chat', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } else {
        res = await apiClient.post('/assistant/chat', {
          message: text,
          scanId: selectedScanId || undefined,
        });
      }

      const d = res.data.data;
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: d.reply,
          provider: d.provider,
          isFallbackRuleBased: d.isFallbackRuleBased,
        },
      ]);
      setEvidenceFiles([]);
      setOcrText('');
      setQrPayload('');
      setBarcode('');
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'assistant', text: extractErrorMessage(err), provider: 'error' }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="surface-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Bot className="w-6 h-6 text-cyan-400 shrink-0" /> AI Security Assistant
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Attach screenshots, product photos, QR codes, or documents. Untrusted inputs are sandboxed against prompt injection.
          </p>
        </div>
        <select
          aria-label="Attach scan context"
          value={selectedScanId}
          onChange={(e) => setSelectedScanId(e.target.value)}
          className="px-3 py-2 rounded-xl border text-xs w-full sm:w-auto sm:max-w-xs min-w-0"
          style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}
        >
          <option value="">General Cybersecurity Mode</option>
          {(historyData || []).map((s) => (
            <option key={s._id} value={s._id}>
              [{s.scanType}] {s.target.slice(0, 35)} ({s.riskScore ?? 'N/A'})
            </option>
          ))}
        </select>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp}
            type="button"
            onClick={() => sendPrompt(qp)}
            className="text-xs px-3 py-2 sm:py-1.5 rounded-full border hover:border-cyan-400 transition cursor-pointer text-left max-w-full break-words"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            {qp}
          </button>
        ))}
      </div>

      {/* Chat Transcript */}
      <div className="surface-card p-4 sm:p-5 space-y-4 min-h-[320px] sm:min-h-[360px] max-h-[500px] overflow-y-auto">
        {messages.map((m, idx) => (
          <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-full sm:max-w-2xl p-3.5 sm:p-4 rounded-2xl text-sm whitespace-pre-wrap break-words min-w-0 ${
                m.role === 'user' ? 'bg-blue-600 text-white' : 'border'
              }`}
              style={m.role !== 'user' ? { backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' } : undefined}
            >
              {m.role === 'assistant' && (
                <div className="flex items-center gap-1.5 text-[10px] font-mono text-cyan-400 mb-1.5">
                  <Shield className="w-3 h-3" />
                  <span>{m.isFallbackRuleBased ? 'Rule-Based Cybersecurity Engine' : m.provider}</span>
                </div>
              )}
              {m.role === 'assistant' ? renderSafeMarkdown(m.text) : m.text}
            </div>
          </div>
        ))}
        {sending && (
          <div className="flex items-center gap-2 text-xs text-cyan-400">
            <Loader2 className="w-4 h-4 animate-spin" /> Analyzing question &amp; attachments...
          </div>
        )}
      </div>

      {showAttach && (
        <ProofPhotoUpload
          title="Attach Screenshot, Product Photo, QR Code, or Document"
          files={evidenceFiles}
          onChange={setEvidenceFiles}
          allowedCategories={['Advertisement screenshot', 'Product photo', 'QR code', 'Barcode', 'Supporting document']}
          acceptExtraMime={['application/pdf', 'text/plain']}
          maxFiles={3}
          enableOcr
          ocrText={ocrText}
          onOcrTextChange={setOcrText}
          enableCodeDecode
          onCodeDecoded={(res) => {
            if (/^\d{8,14}$/.test(res.text)) setBarcode(res.text);
            else setQrPayload(res.text);
          }}
        />
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt();
        }}
        className="flex items-center gap-2 w-full min-w-0"
      >
        <button
          type="button"
          onClick={() => setShowAttach((v) => !v)}
          className={`px-3 sm:px-3.5 py-2.5 sm:py-3 rounded-xl border text-sm inline-flex items-center justify-center shrink-0 cursor-pointer ${showAttach ? 'border-cyan-400 text-cyan-400' : ''}`}
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: showAttach ? undefined : 'var(--border-subtle)' }}
          title="Attach evidence photo, screenshot, QR, or document"
          aria-label="Attach evidence photo, screenshot, QR, or document"
        >
          <Paperclip className="w-4 h-4" />
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about a scan result, attached screenshot, QR code, or scam message..."
          className="flex-1 min-w-0 px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl border text-sm"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        />
        <button
          type="submit"
          disabled={sending}
          className="px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm inline-flex items-center gap-1.5 sm:gap-2 shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" /> Send
        </button>
      </form>
    </div>
  );
}
