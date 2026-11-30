import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { HelpCircle, CheckCircle2, Send } from 'lucide-react';
import apiClient, { extractErrorMessage } from '../../services/apiClient';

const QUIZ = [
  {
    q: 'If a website displays a valid HTTPS padlock icon, does that prove it is legitimate?',
    options: [
      'Yes, HTTPS guarantees the site is safe',
      'No, phishing sites also obtain valid HTTPS certificates',
    ],
    answer: 1,
  },
  {
    q: 'An online store advertises a flagship phone at an 85% discount and accepts only advance personal wallet transfers. What should you do?',
    options: [
      'Avoid paying upfront and inspect domain age & price history',
      'Transfer quickly before the countdown timer ends',
    ],
    answer: 0,
  },
  {
    q: 'Someone calls claiming to be from your bank or digital wallet asking for a 6-digit OTP to prevent account suspension.',
    options: [
      'Share the OTP immediately',
      'Never share OTPs; hang up and call your bank’s official helpline',
    ],
    answer: 1,
  },
];

export default function HelpCenterPage() {
  const [answers, setAnswers] = useState({});
  const [score, setScore] = useState(null);
  const [rating, setRating] = useState(5);
  const [fbMsg, setFbMsg] = useState('');

  const handleGradeQuiz = () => {
    let correct = 0;
    QUIZ.forEach((item, idx) => {
      if (answers[idx] === item.answer) correct += 1;
    });
    setScore(`${correct} / ${QUIZ.length}`);
  };

  const handleFeedback = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/feedback', { category: 'general', rating: Number(rating), message: fbMsg });
      toast.success('Thank you for your feedback!');
      setFbMsg('');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-3">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <HelpCircle className="w-6 h-6 text-cyan-400" /> Help Center & Security Awareness
        </h1>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Understand AI Website Detector risk scores: <strong>0–20</strong> (Low observed risk), <strong>21–45</strong> (Moderate risk),{' '}
          <strong>46–70</strong> (Suspicious), <strong>71–100</strong> (High risk), and <strong>Inconclusive</strong> when evidence is insufficient.
        </p>
      </div>

      {/* Interactive Awareness Quiz */}
      <div className="surface-card p-6 space-y-4">
        <h2 className="text-lg font-bold">Interactive Cybersecurity Awareness Quiz</h2>
        {QUIZ.map((item, idx) => (
          <div key={idx} className="p-4 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
            <div className="text-sm font-semibold">{idx + 1}. {item.q}</div>
            <div className="space-y-1.5">
              {item.options.map((opt, optIdx) => (
                <label key={optIdx} className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="radio"
                    name={`quiz-${idx}`}
                    checked={answers[idx] === optIdx}
                    onChange={() => setAnswers((p) => ({ ...p, [idx]: optIdx }))}
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
        <div className="flex items-center gap-4">
          <button type="button" onClick={handleGradeQuiz} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
            <CheckCircle2 className="w-4 h-4" /> Check Quiz Score
          </button>
          {score && <span className="text-sm font-bold text-emerald-400">Score: {score}</span>}
        </div>
      </div>

      {/* Feedback Form */}
      <div className="surface-card p-6 space-y-4">
        <h2 className="text-lg font-bold">Submit Platform Feedback</h2>
        <form onSubmit={handleFeedback} className="space-y-3">
          <select value={rating} onChange={(e) => setRating(e.target.value)} className="px-3 py-2 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }}>
            {[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r} Stars</option>)}
          </select>
          <textarea rows={3} required value={fbMsg} onChange={(e) => setFbMsg(e.target.value)} placeholder="Share accuracy feedback, feature ideas, or report a bug..." className="w-full p-3 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-deep)', borderColor: 'var(--border-subtle)' }} />
          <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
            <Send className="w-4 h-4" /> Submit Feedback
          </button>
        </form>
      </div>
    </div>
  );
}
