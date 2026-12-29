import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, Lightbulb, ScanText } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SUBJECTS } from '../../data/catalog';
import { apiPost } from '../../lib/api';
import { StudyverseSpinner } from '../../components/Brand';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import {
  consumePendingQAFill,
  FILL_QA_EVENT,
  OPEN_TEXT_QA_EVENT,
} from '../../components/GlobalTextQAOption';

interface CheckResult {
  score: number;
  verdict: 'Correct' | 'Partially Correct' | 'Needs Revision';
  strengths: string[];
  mistakes: string[];
  improvements: string[];
  modelAnswer: string;
}

export const AnswerCheckerPage: React.FC = () => {
  const { profile, language, recordStudyActivity } = useApp();
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [question, setQuestion] = useState('');
  const [studentAnswer, setStudentAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CheckResult | null>(null);

  useEffect(() => {
    const pending = consumePendingQAFill();
    if (pending) {
      if (pending.question) setQuestion(pending.question.slice(0, 2000));
      if (pending.answer) setStudentAnswer(pending.answer.slice(0, 4000));
      setError('');
      setResult(null);
    }

    const onFillQA = (ev: Event) => {
      const custom = ev as CustomEvent<{ question?: string; answer?: string }>;
      if (!custom.detail) return;
      if (custom.detail.question) setQuestion(custom.detail.question.slice(0, 2000));
      if (custom.detail.answer) setStudentAnswer(custom.detail.answer.slice(0, 4000));
      setError('');
      setResult(null);
    };

    window.addEventListener(FILL_QA_EVENT, onFillQA);
    return () => window.removeEventListener(FILL_QA_EVENT, onFillQA);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !studentAnswer.trim()) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const data = await apiPost<CheckResult>('/api/ai/answer-check', {
        question,
        studentAnswer,
        subject,
        gradeLevel: profile?.gradeLevel || 10,
        language,
      });
      setResult(data);
      void recordStudyActivity(4, 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">AI Answer Checker</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Enter your answer alongside the question to get mistake explanations and a model response.
            </p>
          </div>
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs font-semibold text-[#10152B] dark:text-white"
          >
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="mt-4 rounded-xl bg-[#7047EB]/8 dark:bg-[#7047EB]/18 border border-[#7047EB]/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Info className="w-4 h-4 text-[#7047EB] dark:text-[#C4B5FD] shrink-0 mt-0.5" />
            <p className="text-xs leading-relaxed text-[#2D235C] dark:text-[#E2DCFF]">
              <span className="font-extrabold">Note:</span> Paste your Question and Answer in the separate boxes below, or use the{' '}
              <span className="font-extrabold">Text</span> option if the words{' '}
              <span className="font-extrabold underline decoration-[#7047EB]/60">&ldquo;Question&rdquo;</span>{' '}
              and{' '}
              <span className="font-extrabold underline decoration-[#7047EB]/60">&ldquo;Answer&rdquo;</span>{' '}
              are written in your pasted text.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent(OPEN_TEXT_QA_EVENT))}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white sv-gradient-bg hover:opacity-95 transition cursor-pointer shrink-0 shadow-xs"
          >
            <ScanText className="w-3.5 h-3.5 shrink-0" />
            Text · Separate Q&amp;A
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wide text-[#7047EB] dark:text-[#C4B5FD]">
              Question (Paste separately)
            </label>
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Paste or type your question here, e.g., Why does a concave mirror form a real image when an object is placed beyond the focus?"
              className="w-full rounded-xl border border-[#7047EB]/30 dark:border-[#7047EB]/40 bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm text-[#10152B] dark:text-white"
              required
            />
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wide text-[#0F9486] dark:text-[#5EEAD4]">
              Your Answer (Paste separately)
            </label>
            <textarea
              rows={4}
              value={studentAnswer}
              onChange={(e) => setStudentAnswer(e.target.value)}
              placeholder="Paste or write your full answer here..."
              className="w-full rounded-xl border border-[#19B8A6]/30 dark:border-[#19B8A6]/40 bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm text-[#10152B] dark:text-white"
              required
            />
          </div>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl px-6 py-2.5 text-sm font-semibold text-white sv-gradient-bg disabled:opacity-50 cursor-pointer"
            >
              Evaluate Answer
            </button>
            {loading && <StudyverseSpinner size="sm" label="Reviewing your answer..." />}
          </div>
        </form>
      </div>

      {result && (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E4E7F5] dark:border-[#222B52]">
            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Evaluation Verdict</p>
              <h3 className="mt-1 text-2xl font-extrabold text-[#10152B] dark:text-white">{result.verdict}</h3>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="font-mono text-3xl font-extrabold tabular-nums text-[#7047EB] dark:text-[#A78BFA]">
                {result.score}/100
              </div>
              <SaveToNotebookButton
                draft={{
                  title: `Answer Check · ${subject} (${result.score}/100)`,
                  content: `Question: ${question}\n\nYour Answer: ${studentAnswer}\n\nVerdict: ${result.verdict} (${result.score}/100)\n\nStrengths:\n- ${result.strengths.join('\n- ')}\n\nImprovements:\n- ${result.improvements.join('\n- ')}\n\nModel Answer:\n${result.modelAnswer}`,
                  saveAs: 'both',
                  sourceType: 'note',
                  artifactKind: 'note',
                  featureLabel: 'AI Answer Checker',
                }}
              />
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-4 text-sm">
            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-900/15 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4" /> Strengths
              </div>
              <ul className="mt-2 space-y-1 text-xs text-emerald-900 dark:text-emerald-100 list-disc pl-4">
                {result.strengths.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>

            <div className="rounded-xl bg-rose-50/70 dark:bg-rose-900/15 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                <AlertTriangle className="w-4 h-4" /> Mistakes / Gaps
              </div>
              <ul className="mt-2 space-y-1 text-xs text-rose-900 dark:text-rose-100 list-disc pl-4">
                {result.mistakes.length ? result.mistakes.map((m, i) => <li key={i}>{m}</li>) : <li>No major errors found.</li>}
              </ul>
            </div>

            <div className="rounded-xl bg-amber-50/70 dark:bg-amber-900/15 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                <Lightbulb className="w-4 h-4" /> Improvements
              </div>
              <ul className="mt-2 space-y-1 text-xs text-amber-900 dark:text-amber-100 list-disc pl-4">
                {result.improvements.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            </div>
          </div>

          <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-4">
            <h4 className="text-xs font-bold text-[#10152B] dark:text-white">Model Answer</h4>
            <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{result.modelAnswer}</p>
          </div>
        </div>
      )}
    </div>
  );
};
