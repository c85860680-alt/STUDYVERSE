import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Play, Plus, RotateCcw, Sparkles, SplitSquareVertical, Trash2, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SUBJECTS } from '../../data/catalog';
import { apiPost } from '../../lib/api';
import { StudyverseSpinner } from '../../components/Brand';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';

interface GeneratedQuestion {
  type?: 'mcq' | 'true_false' | 'short_answer';
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  topicTag?: string;
}

const COUNT_PRESETS = [1, 5, 10, 15, 20, 25];

export const QuizToolsPage: React.FC<{ mode: 'notes-quiz' | 'mock-exam' | 'answer-timer' }> = ({ mode }) => {
  const { profile, language, recordQuizResult } = useApp();
  const [notes, setNotes] = useState('');
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [topic, setTopic] = useState('Core Concepts Revision');
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [questionCount, setQuestionCount] = useState(mode === 'mock-exam' ? 8 : 5);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(mode === 'answer-timer' ? 3 : 8);
  const [includeTypes, setIncludeTypes] = useState<string[]>(['mcq', 'true_false', 'short_answer']);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerActive, setTimerActive] = useState(false);

  // Text-only Custom Q&A Builder (separate Question paste & Answer paste)
  const [inputMode, setInputMode] = useState<'ai' | 'custom'>('ai');
  const [customQ, setCustomQ] = useState('');
  const [customA, setCustomA] = useState('');
  const [customPairs, setCustomPairs] = useState<Array<{ question: string; answer: string }>>([]);

  const isTimed = mode === 'mock-exam' || mode === 'answer-timer';

  // Countdown timer with automatic submit
  useEffect(() => {
    if (!timerActive || submitted || questions.length === 0) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((e) => e + 1);
      if (isTimed) {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            window.clearInterval(id);
            setSubmitted(true);
            setTimerActive(false);
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerActive, submitted, questions.length, isTimed]);

  // Persist result when submitted
  useEffect(() => {
    if (!submitted || questions.length === 0) return;
    const correctCount = questions.reduce((acc, q, idx) => {
      const userAns = (answers[idx] || '').trim().toLowerCase();
      const target = (q.correctAnswer || '').trim().toLowerCase();
      if (!userAns) return acc;
      if (q.type === 'short_answer') {
        const keywords = target.split(/\s+/).filter((w) => w.length > 3);
        const hits = keywords.filter((w) => userAns.includes(w.replace(/[.,;]/g, '')));
        return hits.length >= Math.max(1, Math.floor(keywords.length * 0.4)) ? acc + 1 : acc;
      }
      return userAns === target ? acc + 1 : acc;
    }, 0);
    const accuracyPercent = Math.round((correctCount / questions.length) * 100);
    void recordQuizResult({
      source: mode,
      title: title || `${subject} Practice`,
      subject,
      correctCount,
      totalQuestions: questions.length,
      accuracyPercent,
      durationSeconds: elapsedSeconds,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted]);

  const toggleType = (t: string) => {
    setIncludeTypes((prev) => (prev.includes(t) ? (prev.length > 1 ? prev.filter((x) => x !== t) : prev) : [...prev, t]));
  };

  const generate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitted(false);
    setAnswers({});
    setElapsedSeconds(0);
    setLoading(true);
    const clampedCount = Math.max(1, Math.min(25, Math.round(Number(questionCount) || 5)));
    try {
      if (mode === 'notes-quiz' || notes.trim().length > 0) {
        const res = await apiPost<{ title: string; questions: GeneratedQuestion[] }>('/api/ai/notes-to-quiz', {
          notes,
          difficulty,
          questionCount: clampedCount,
          types: mode === 'notes-quiz' ? includeTypes : ['mcq', 'true_false'],
          gradeLevel: profile?.gradeLevel || 10,
          language,
        });
        setTitle(res.title || `${subject} ${mode === 'mock-exam' ? 'Mock Exam' : mode === 'answer-timer' ? 'Timed Quiz' : 'Notes Quiz'}`);
        setQuestions(res.questions || []);
      } else {
        const res = await apiPost<{ examTitle: string; questions: GeneratedQuestion[] }>('/api/ai/exam-generate', {
          gradeLevel: profile?.gradeLevel || 10,
          subject,
          topic,
          questionCount: clampedCount,
          difficulty,
          language,
        });
        setTitle(res.examTitle || `${subject} Mock Exam`);
        setQuestions(res.questions || []);
      }
      if (isTimed) {
        setSecondsLeft(Math.max(1, timeLimitMinutes) * 60);
      }
      setTimerActive(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate questions.');
    } finally {
      setLoading(false);
    }
  };

  const addCustomPair = () => {
    const q = customQ.trim();
    const a = customA.trim();
    if (!q || !a) {
      setError('Paste both a Question and an Answer to add a pair.');
      return;
    }
    setError('');
    setCustomPairs((prev) => [...prev, { question: q, answer: a }]);
    setCustomQ('');
    setCustomA('');
  };

  const startCustomQuiz = () => {
    const pendingQ = customQ.trim();
    const pendingA = customA.trim();
    const allPairs =
      pendingQ && pendingA ? [...customPairs, { question: pendingQ, answer: pendingA }] : customPairs;
    if (allPairs.length === 0) {
      setError('Add at least one Question and Answer pair first.');
      return;
    }
    setError('');
    setSubmitted(false);
    setAnswers({});
    setElapsedSeconds(0);
    setTitle(`${subject} Custom Q&A Quiz`);
    setQuestions(
      allPairs.map((pair) => ({
        type: 'short_answer',
        question: pair.question,
        options: [],
        correctAnswer: pair.answer,
        explanation: 'Compare your answer against your pasted model answer above.',
      }))
    );
    if (pendingQ && pendingA) {
      setCustomPairs(allPairs);
      setCustomQ('');
      setCustomA('');
    }
    if (isTimed) {
      setSecondsLeft(Math.max(1, timeLimitMinutes) * 60);
    }
    setTimerActive(true);
  };

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const score = questions.reduce((acc, q, idx) => {
    const userAns = (answers[idx] || '').trim().toLowerCase();
    const target = (q.correctAnswer || '').trim().toLowerCase();
    if (!userAns) return acc;
    if (q.type === 'short_answer') {
      const keywords = target.split(/\s+/).filter((w) => w.length > 3);
      const hits = keywords.filter((w) => userAns.includes(w.replace(/[.,;]/g, '')));
      return hits.length >= Math.max(1, Math.floor(keywords.length * 0.4)) ? acc + 1 : acc;
    }
    return userAns === target ? acc + 1 : acc;
  }, 0);

  const heading = mode === 'notes-quiz' ? 'Notes to Quiz' : mode === 'mock-exam' ? 'Mock Exams' : 'Answer Timer';
  const subtitle =
    mode === 'notes-quiz'
      ? 'Paste your study notes to auto-generate MCQs, true/false, and short-answer questions.'
      : mode === 'mock-exam'
      ? 'Create a timed mock examination tailored to your class and subject.'
      : 'Practice against a strict countdown timer that automatically submits when time expires.';

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">{heading}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{subtitle}</p>
          </div>
          {questions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <SaveToNotebookButton
                label="Save this in my Notebook"
                draft={{
                  title: title || `${subject} ${heading}`,
                  content: questions
                    .map((q, i) => `${i + 1}. ${q.question}\nAnswer: ${q.correctAnswer}\n${q.explanation}`)
                    .join('\n\n'),
                  saveAs: 'both',
                  sourceType: 'note',
                  artifactKind: 'quiz',
                  quiz: questions.map((q) => ({
                    question: q.question,
                    options: q.options?.length === 4 ? q.options : [q.correctAnswer, 'Option B', 'Option C', 'Option D'],
                    correctAnswer: q.correctAnswer,
                    explanation: q.explanation,
                  })),
                  featureLabel: heading,
                }}
              />
              {isTimed && (
                <div
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 font-mono text-sm font-bold tabular-nums ${
                    secondsLeft < 60 && !submitted
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300'
                      : 'bg-[#7047EB]/12 text-[#7047EB] dark:bg-[#7047EB]/25 dark:text-[#C4B5FD]'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  {submitted ? `Done in ${formatTime(elapsedSeconds)}` : formatTime(secondsLeft)}
                </div>
              )}
            </div>
          )}
        </div>

        {questions.length === 0 && (
          <div className="mt-6 space-y-5">
            {/* Switch between AI Generation and Separate Q&A Paste */}
            <div className="flex items-center gap-2 p-1 rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52]">
              <button
                type="button"
                onClick={() => {
                  setInputMode('ai');
                  setError('');
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
                  inputMode === 'ai'
                    ? 'bg-white dark:bg-[#192248] text-[#7047EB] dark:text-[#C4B5FD] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate with AI (Text)
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputMode('custom');
                  setError('');
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
                  inputMode === 'custom'
                    ? 'bg-white dark:bg-[#192248] text-[#7047EB] dark:text-[#C4B5FD] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <SplitSquareVertical className="w-3.5 h-3.5" />
                Separate Q &amp; A Paste ({customPairs.length})
              </button>
            </div>

            {inputMode === 'custom' ? (
              <div className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Subject</label>
                    <select
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
                    >
                      {SUBJECTS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  {isTimed && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Time Limit (mins)</label>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={timeLimitMinutes}
                        onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white tabular-nums"
                      />
                    </div>
                  )}
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wide text-[#7047EB] dark:text-[#C4B5FD]">
                      Question (Paste separately)
                    </label>
                    <textarea
                      rows={3}
                      value={customQ}
                      onChange={(e) => setCustomQ(e.target.value)}
                      placeholder="Paste or type your quiz question here..."
                      className="w-full rounded-xl border border-[#7047EB]/35 dark:border-[#7047EB]/45 bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wide text-[#0F9486] dark:text-[#5EEAD4]">
                      Answer (Paste separately)
                    </label>
                    <textarea
                      rows={3}
                      value={customA}
                      onChange={(e) => setCustomA(e.target.value)}
                      placeholder="Paste or type the correct answer here..."
                      className="w-full rounded-xl border border-[#19B8A6]/35 dark:border-[#19B8A6]/45 bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#19B8A6]"
                    />
                  </div>
                </div>

                {error && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={addCustomPair}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#7047EB]/40 px-4 py-2 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/10 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Add Q &amp; A Pair
                  </button>
                  <button
                    type="button"
                    onClick={startCustomQuiz}
                    className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    Start Custom Quiz ({customPairs.length + (customQ.trim() && customA.trim() ? 1 : 0)})
                  </button>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Uses 0 credits</span>
                </div>

                {customPairs.length > 0 && (
                  <ul className="divide-y divide-[#E4E7F5] dark:divide-[#222B52] rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F8F9FD] dark:bg-[#0B0F21] max-h-56 overflow-y-auto">
                    {customPairs.map((pair, idx) => (
                      <li key={idx} className="px-4 py-3 flex items-start justify-between gap-3 text-xs">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="font-bold text-[#10152B] dark:text-white">
                            <span className="text-[#7047EB] dark:text-[#C4B5FD]">Q{idx + 1}:</span> {pair.question}
                          </div>
                          <div className="text-slate-600 dark:text-slate-300">
                            <span className="font-bold text-[#0F9486] dark:text-[#5EEAD4]">A:</span> {pair.answer}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCustomPairs((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                          aria-label="Remove Q&A pair"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
            <form onSubmit={generate} className="space-y-4">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Subject</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
                >
                  {SUBJECTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Difficulty</label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>

              {isTimed && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Time Limit (mins)</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={timeLimitMinutes}
                    onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white tabular-nums"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                How many questions do you want to create?
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {COUNT_PRESETS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setQuestionCount(n)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer tabular-nums ${
                      questionCount === n
                        ? 'bg-[#7047EB] text-white border-[#7047EB]'
                        : 'border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] text-slate-700 dark:text-slate-200 hover:border-[#7047EB]/50'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <div className="inline-flex items-center gap-1.5 ml-1">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Custom:</span>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={questionCount}
                    onChange={(e) => setQuestionCount(Math.max(1, Math.min(25, Math.round(Number(e.target.value) || 1))))}
                    className="w-20 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-1.5 text-xs font-bold text-[#10152B] dark:text-white tabular-nums"
                    aria-label="Custom number of questions"
                  />
                  <span className="text-[11px] text-slate-400">(1–25)</span>
                </div>
              </div>
            </div>

            {mode === 'notes-quiz' ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Question Types</label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: 'mcq', label: 'Multiple Choice' },
                      { id: 'true_false', label: 'True / False' },
                      { id: 'short_answer', label: 'Short Answer' },
                    ].map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => toggleType(t.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                          includeTypes.includes(t.id)
                            ? 'bg-[#7047EB] text-white border-[#7047EB]'
                            : 'border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Paste Study Notes</label>
                  <textarea
                    rows={6}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Paste your chapter notes or textbook summary here..."
                    className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                    required
                  />
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Topic / Chapter Focus</label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g., Quadratic Equations, Cell Division, Thermodynamics"
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                  required
                />
                <textarea
                  rows={notes ? 4 : 2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional: paste syllabus or chapter notes here..."
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-xs text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                />
                {notes && (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#7047EB]/8 dark:bg-[#7047EB]/18 px-3 py-2 text-xs text-[#7047EB] dark:text-[#C4B5FD]">
                    <span className="truncate">Notes attached ({notes.length.toLocaleString()} chars) — questions will be generated directly from this text.</span>
                    <button type="button" onClick={() => setNotes('')} className="font-bold hover:underline shrink-0 cursor-pointer">
                      Remove
                    </button>
                  </div>
                )}
              </div>
            )}

            {error && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}

            <div className="flex items-center gap-4">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold text-white sv-gradient-bg disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                {mode === 'notes-quiz' ? 'Generate Quiz' : isTimed ? 'Start Timed Session' : 'Start Exam'}
              </button>
              {loading && <StudyverseSpinner size="sm" label="Generating questions..." />}
            </div>
          </form>
            )}
          </div>
        )}
      </div>

      {/* Active Quiz / Exam */}
      {questions.length > 0 && (
        <div className="space-y-4">
          {submitted && (
            <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#19B8A6]">Result Saved to Progress Dashboard</p>
                <h3 className="mt-1 text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">
                  {score} / {questions.length} Correct ({Math.round((score / questions.length) * 100)}%)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Completed in {formatTime(elapsedSeconds)} · {title}
                </p>
              </div>
              <button
                onClick={() => {
                  setQuestions([]);
                  setSubmitted(false);
                  setAnswers({});
                  setTimerActive(false);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-4 py-2 text-sm font-semibold text-[#10152B] dark:text-white cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5"
              >
                <RotateCcw className="w-4 h-4" />
                New Session
              </button>
            </div>
          )}

          {questions.map((q, idx) => {
            const userAns = answers[idx] || '';
            const isCorrect =
              submitted &&
              (q.type === 'short_answer'
                ? q.correctAnswer
                    .toLowerCase()
                    .split(/\s+/)
                    .filter((w) => w.length > 3 && userAns.toLowerCase().includes(w.replace(/[.,;]/g, ''))).length >=
                  1
                : userAns.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase());

            return (
              <div
                key={idx}
                className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <h4 className="text-sm sm:text-base font-bold text-[#10152B] dark:text-white">
                    {idx + 1}. {q.question}
                  </h4>
                  {submitted && (
                    isCorrect ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                    ) : (
                      <XCircle className="w-5 h-5 text-rose-500 shrink-0" />
                    )
                  )}
                </div>

                {q.options && q.options.length > 0 ? (
                  <div className="mt-4 grid sm:grid-cols-2 gap-2.5">
                    {q.options.map((opt) => {
                      const selected = userAns === opt;
                      const isRightOpt = submitted && opt.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
                      return (
                        <button
                          key={opt}
                          type="button"
                          disabled={submitted}
                          onClick={() => setAnswers((prev) => ({ ...prev, [idx]: opt }))}
                          className={`text-left rounded-xl border px-4 py-2.5 text-sm transition cursor-pointer ${
                            isRightOpt
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-800 dark:text-emerald-200 font-semibold'
                              : selected
                              ? submitted
                                ? 'border-rose-500 bg-rose-50 dark:bg-rose-900/20 text-rose-800 dark:text-rose-200'
                                : 'border-[#7047EB] bg-[#7047EB]/10 text-[#10152B] dark:text-white font-semibold'
                              : 'border-[#E4E7F5] dark:border-[#222B52] text-slate-700 dark:text-slate-200 hover:border-[#7047EB]/50'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <textarea
                    rows={3}
                    disabled={submitted}
                    value={userAns}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [idx]: e.target.value }))}
                    placeholder="Type your short answer..."
                    className="mt-3 w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm text-[#10152B] dark:text-white"
                  />
                )}

                {submitted && (
                  <div className="mt-4 pt-3 border-t border-[#E4E7F5] dark:border-[#222B52] text-xs space-y-1">
                    <p className="font-semibold text-[#10152B] dark:text-white">
                      Correct answer: <span className="text-emerald-600 dark:text-emerald-400">{q.correctAnswer}</span>
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{q.explanation}</p>
                  </div>
                )}
              </div>
            );
          })}

          {!submitted && (
            <div className="flex justify-end gap-3">
              <button
                onClick={() => {
                  setQuestions([]);
                  setTimerActive(false);
                }}
                className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-5 py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setSubmitted(true);
                  setTimerActive(false);
                }}
                className="rounded-xl px-6 py-2.5 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
              >
                Submit Answers
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
