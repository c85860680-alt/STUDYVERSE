import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  FileText,
  Info,
  RotateCcw,
  ScanText,
  SplitSquareVertical,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useNotebookBridge } from '../context/NotebookBridgeContext';

export const OPEN_TEXT_QA_EVENT = 'sv:open-text-qa';
export const FILL_QA_EVENT = 'sv:fill-qa';
export const PENDING_QA_STORAGE_KEY = 'sv_pending_qa_fill';

export interface QAPair {
  question: string;
  answer: string;
}

export interface QAParseResult {
  rawText: string;
  detectedLanguage?: string;
  hasQuestionWord: boolean;
  hasAnswerWord: boolean;
  verified: boolean;
  pairs: QAPair[];
  message: string;
}

interface PendingQAFill {
  question: string;
  answer: string;
  detectedLanguage?: string;
}

const QUESTION_WORD_RE = /\bquestions?\b/i;
const ANSWER_WORD_RE = /\banswers?\b/i;
const LEADING_Q_LABEL_RE = /^\s*(?:\d+[.)]\s*)?questions?(?:\s*(?:no\.?|#)?\s*\d+)?\s*[:.\-–—)]*\s*/i;
const LEADING_A_LABEL_RE = /^\s*(?:\d+[.)]\s*)?answers?(?:\s*(?:no\.?|#)?\s*\d+)?\s*[:.\-–—)]*\s*/i;

function pairFromTokens(
  text: string,
  matches: Array<{ index: number; end: number; kind: 'question' | 'answer' }>
): QAPair[] {
  const pairs: QAPair[] = [];
  let currentQuestion = '';
  let currentAnswer = '';
  let hasOpenQuestion = false;
  let hasOpenAnswer = false;

  const flush = () => {
    const q = currentQuestion.trim();
    const a = currentAnswer.trim();
    if (q || a) {
      pairs.push({ question: q, answer: a });
    }
    currentQuestion = '';
    currentAnswer = '';
    hasOpenQuestion = false;
    hasOpenAnswer = false;
  };

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const chunk = text.slice(m.end, nextStart).trim();

    if (m.kind === 'question') {
      if (hasOpenAnswer || hasOpenQuestion) {
        flush();
      }
      currentQuestion = chunk;
      hasOpenQuestion = true;
    } else {
      if (hasOpenAnswer) {
        flush();
      }
      currentAnswer = currentAnswer ? `${currentAnswer}\n${chunk}` : chunk;
      hasOpenAnswer = true;
    }
  }
  flush();
  return pairs.filter((p) => p.question || p.answer);
}

/**
 * Strictly separates and verifies Question vs Answer ONLY when BOTH literal
 * English words "Question" and "Answer" appear in the pasted text.
 */
export function parseQATextStrictly(rawText: string): QAParseResult {
  const trimmed = String(rawText || '').trim();
  const hasQuestionWord = QUESTION_WORD_RE.test(trimmed);
  const hasAnswerWord = ANSWER_WORD_RE.test(trimmed);
  const verified = Boolean(trimmed && hasQuestionWord && hasAnswerWord);

  if (!verified) {
    const missing: string[] = [];
    if (!hasQuestionWord) missing.push('"Question"');
    if (!hasAnswerWord) missing.push('"Answer"');
    return {
      rawText: trimmed,
      hasQuestionWord,
      hasAnswerWord,
      verified: false,
      pairs: [],
      message: !trimmed
        ? 'Please paste your text first.'
        : `Not verified: This option only verifies when both the word "Question" and the word "Answer" are written. Missing: ${missing.join(' and ')}.`,
    };
  }

  // Pass 1: Line-anchored headers like "Question:", "Question 1.", "Answer:", "ANSWER"
  const lineHeaderRe = /(?:^|\n)[ \t]*(?:\d+[.)][ \t]*)?(question|answer)s?(?:[ \t]*(?:no\.?|#)?[ \t]*\d+)?(?:[ \t]*[:.\-–—)]+[ \t]*|[ \t]*(?=\n|$))/gi;
  const lineMatches: Array<{ index: number; end: number; kind: 'question' | 'answer' }> = [];
  let match: RegExpExecArray | null;
  while ((match = lineHeaderRe.exec(trimmed)) !== null) {
    lineMatches.push({
      index: match.index,
      end: match.index + match[0].length,
      kind: match[1].toLowerCase() === 'question' ? 'question' : 'answer',
    });
  }

  let pairs: QAPair[] = [];
  const hasLineQ = lineMatches.some((m) => m.kind === 'question');
  const hasLineA = lineMatches.some((m) => m.kind === 'answer');
  if (hasLineQ && hasLineA) {
    pairs = pairFromTokens(trimmed, lineMatches);
  }

  // Pass 2: Inline labeled markers with punctuation like "Question: ... Answer: ..."
  if (pairs.length === 0) {
    const inlineRe = /(?:^|[\s(])(question|answer)s?(?:[ \t]*(?:no\.?|#)?[ \t]*\d+)?[ \t]*[:\-–—][ \t]*/gi;
    const inlineMatches: Array<{ index: number; end: number; kind: 'question' | 'answer' }> = [];
    while ((match = inlineRe.exec(trimmed)) !== null) {
      const leadOffset = match[0].search(/question|answer/i);
      inlineMatches.push({
        index: match.index + Math.max(0, leadOffset),
        end: match.index + match[0].length,
        kind: match[1].toLowerCase() === 'question' ? 'question' : 'answer',
      });
    }
    const hasInlineQ = inlineMatches.some((m) => m.kind === 'question');
    const hasInlineA = inlineMatches.some((m) => m.kind === 'answer');
    if (hasInlineQ && hasInlineA) {
      pairs = pairFromTokens(trimmed, inlineMatches);
    }
  }

  // Pass 3: Fallback split around the first literal "Answer" word occurrence
  if (pairs.length === 0) {
    const answerPos = trimmed.search(/\banswers?(?:\s*(?:no\.?|#)?\s*\d+)?\s*[:.\-–—)]*/i);
    if (answerPos > 0) {
      const before = trimmed.slice(0, answerPos).replace(LEADING_Q_LABEL_RE, '').trim();
      const after = trimmed.slice(answerPos).replace(LEADING_A_LABEL_RE, '').trim();
      pairs = [{ question: before, answer: after }];
    } else {
      pairs = [{ question: trimmed.replace(LEADING_Q_LABEL_RE, '').trim(), answer: '' }];
    }
  }

  return {
    rawText: trimmed,
    hasQuestionWord,
    hasAnswerWord,
    verified: true,
    pairs,
    message: `Verified! Both "Question" and "Answer" words were detected (${pairs.length} item${pairs.length === 1 ? '' : 's'} separated).`,
  };
}

export function savePendingQAFill(payload: PendingQAFill): void {
  try {
    sessionStorage.setItem(PENDING_QA_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function consumePendingQAFill(): PendingQAFill | null {
  try {
    const raw = sessionStorage.getItem(PENDING_QA_STORAGE_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_QA_STORAGE_KEY);
    const parsed = JSON.parse(raw) as PendingQAFill;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      question: String(parsed.question || ''),
      answer: String(parsed.answer || ''),
      detectedLanguage: parsed.detectedLanguage,
    };
  } catch {
    return null;
  }
}

export const GlobalTextQAButton: React.FC<{
  label?: string;
  compact?: boolean;
  className?: string;
}> = ({ label = 'Text', compact = true, className }) => {
  const { setRoute } = useApp();
  const { openSaveModal } = useNotebookBridge();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'separate' | 'text'>('separate');
  const [separateQuestion, setSeparateQuestion] = useState<string>('');
  const [separateAnswer, setSeparateAnswer] = useState<string>('');
  const [pastedText, setPastedText] = useState<string>('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<QAParseResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const resetAll = useCallback(() => {
    setSeparateQuestion('');
    setSeparateAnswer('');
    setPastedText('');
    setError('');
    setResult(null);
    setCopiedKey(null);
  }, []);

  const closeModal = useCallback(() => {
    setOpen(false);
  }, []);

  const handleCopy = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // clipboard fallback ignored safely
    }
  }, []);

  const handleAnalyzeText = useCallback(() => {
    setError('');
    const parsed = parseQATextStrictly(pastedText);
    if (!parsed.rawText) {
      setError('Please paste your Question and Answer text first.');
      setResult(null);
      return;
    }
    setResult(parsed);
  }, [pastedText]);

  // Global listener so any feature (e.g. Answer Checker) can open this modal
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_TEXT_QA_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_TEXT_QA_EVENT, onOpen);
  }, []);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeModal]);

  const handleSendToAnswerChecker = (pair: QAPair) => {
    const payload: PendingQAFill = {
      question: pair.question,
      answer: pair.answer,
      detectedLanguage: result?.detectedLanguage,
    };
    savePendingQAFill(payload);
    window.dispatchEvent(new CustomEvent<PendingQAFill>(FILL_QA_EVENT, { detail: payload }));
    setRoute('answer-checker');
    closeModal();
  };

  const handleSaveToNotebook = (pair: QAPair, idx: number, total = 1) => {
    openSaveModal({
      title: total > 1 ? `Verified Q&A #${idx + 1}` : 'Question & Answer',
      content: `Question:\n${pair.question || '(empty)'}\n\nAnswer:\n${pair.answer || '(empty)'}`,
      saveAs: 'both',
      sourceType: 'note',
      artifactKind: 'note',
      featureLabel: 'Text Q&A Tool',
    });
    closeModal();
  };

  const modalContent = open ? (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Text Question and Answer Tool"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
    >
      <div className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#25305E] shadow-2xl overflow-hidden">
        <div className="sv-top-stripe h-1 w-full shrink-0" />

        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#E4E7F5] dark:border-[#222B52] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#7047EB] via-[#E83E8C] to-[#FF914D] text-white flex items-center justify-center shadow-xs shrink-0">
              <ScanText className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-[#10152B] dark:text-white truncate">
                Text · Separate Question &amp; Answer
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Paste Question and Answer separately, or auto-separate pasted full text
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="p-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer shrink-0"
            aria-label="Close Text option"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Mandatory User-Requested Note */}
          <div className="rounded-xl bg-[#7047EB]/8 dark:bg-[#7047EB]/18 border border-[#7047EB]/30 px-4 py-3 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#7047EB] dark:text-[#C4B5FD] shrink-0 mt-0.5" />
            <p className="text-xs leading-relaxed text-[#2D235C] dark:text-[#E2DCFF]">
              <span className="font-extrabold">Note:</span> Use{' '}
              <span className="font-extrabold">Separate Q &amp; A</span> to paste your Question and Answer in their own boxes, or use{' '}
              <span className="font-extrabold">Paste Full Text</span> if the words{' '}
              <span className="font-extrabold underline decoration-[#7047EB]/60">&ldquo;Question&rdquo;</span>{' '}
              and{' '}
              <span className="font-extrabold underline decoration-[#7047EB]/60">&ldquo;Answer&rdquo;</span>{' '}
              are written in your text.
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="flex items-center gap-2 p-1 rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52]">
            <button
              type="button"
              onClick={() => {
                setTab('separate');
                setError('');
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
                tab === 'separate'
                  ? 'bg-white dark:bg-[#192248] text-[#7047EB] dark:text-[#C4B5FD] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <SplitSquareVertical className="w-3.5 h-3.5" />
              Separate Q &amp; A
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('text');
                setError('');
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition cursor-pointer ${
                tab === 'text'
                  ? 'bg-white dark:bg-[#192248] text-[#7047EB] dark:text-[#C4B5FD] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              Paste Full Text
            </button>
          </div>

          {/* Separate Question & Answer Paste Panel */}
          {tab === 'separate' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold uppercase tracking-wide text-[#7047EB] dark:text-[#C4B5FD]">
                    Question (Paste separately)
                  </label>
                  {separateQuestion && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(separateQuestion, 'sep-q')}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#7047EB] dark:text-slate-400 dark:hover:text-[#C4B5FD] cursor-pointer"
                    >
                      {copiedKey === 'sep-q' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-500" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copy
                        </>
                      )}
                    </button>
                  )}
                </div>
                <textarea
                  rows={3}
                  value={separateQuestion}
                  onChange={(e) => setSeparateQuestion(e.target.value)}
                  placeholder="Paste or type your question here..."
                  className="w-full rounded-xl border border-[#7047EB]/35 dark:border-[#7047EB]/45 bg-[#F8F9FD] dark:bg-[#0B0F21] p-3 text-xs sm:text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold uppercase tracking-wide text-[#0F9486] dark:text-[#5EEAD4]">
                    Answer (Paste separately)
                  </label>
                  {separateAnswer && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(separateAnswer, 'sep-a')}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#0F9486] dark:text-slate-400 dark:hover:text-[#5EEAD4] cursor-pointer"
                    >
                      {copiedKey === 'sep-a' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-500" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copy
                        </>
                      )}
                    </button>
                  )}
                </div>
                <textarea
                  rows={4}
                  value={separateAnswer}
                  onChange={(e) => setSeparateAnswer(e.target.value)}
                  placeholder="Paste or type your answer here..."
                  className="w-full rounded-xl border border-[#19B8A6]/35 dark:border-[#19B8A6]/45 bg-[#F8F9FD] dark:bg-[#0B0F21] p-3 text-xs sm:text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#19B8A6]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Text-only · 0 credits to paste &amp; save
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!separateQuestion.trim() && !separateAnswer.trim()}
                    onClick={() =>
                      handleSaveToNotebook(
                        { question: separateQuestion.trim(), answer: separateAnswer.trim() },
                        0,
                        1
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] text-slate-700 dark:text-slate-200 hover:border-[#7047EB]/50 disabled:opacity-50 transition cursor-pointer"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5 text-[#7047EB] dark:text-[#C4B5FD]" />
                    Save to Notebook
                  </button>
                  <button
                    type="button"
                    disabled={!separateQuestion.trim() || !separateAnswer.trim()}
                    onClick={() =>
                      handleSendToAnswerChecker({
                        question: separateQuestion.trim(),
                        answer: separateAnswer.trim(),
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white sv-gradient-bg disabled:opacity-50 transition cursor-pointer shadow-xs"
                  >
                    Check in AI Answer Checker
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Paste Full Text Panel (strict word verification, 0 credits) */}
          {tab === 'text' && (
            <div className="space-y-3">
              <div className="space-y-2.5">
                <textarea
                  rows={5}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder={'Example:\nQuestion: Why do plants appear green?\nAnswer: Plants appear green because chlorophyll reflects green light.'}
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F8F9FD] dark:bg-[#0B0F21] p-3 text-xs sm:text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Instant check · Uses 0 credits for pasted text
                  </span>
                  <button
                    type="button"
                    onClick={handleAnalyzeText}
                    disabled={!pastedText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white sv-gradient-bg disabled:opacity-50 cursor-pointer shadow-xs"
                  >
                    <ScanText className="w-3.5 h-3.5" />
                    Separate &amp; Verify
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-900/25 border border-rose-200 dark:border-rose-800 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {result && (
                <div className="space-y-3 pt-1">
                  {result.verified ? (
                    <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/70 px-4 py-3 flex items-start gap-2.5">
                      <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-emerald-800 dark:text-emerald-200">
                          Verified · Question &amp; Answer Found
                        </div>
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-0.5">
                          {result.message}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/70 px-4 py-3 flex items-start gap-2.5">
                      <AlertTriangle className="w-4.5 h-4.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                          Not Verified — Required Words Missing
                        </div>
                        <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                          {result.message}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-bold">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                              result.hasQuestionWord
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                            }`}
                          >
                            {result.hasQuestionWord ? 'Found' : 'Missing'}: &ldquo;Question&rdquo;
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                              result.hasAnswerWord
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                            }`}
                          >
                            {result.hasAnswerWord ? 'Found' : 'Missing'}: &ldquo;Answer&rdquo;
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {result.verified && result.pairs.length > 0 && (
                    <div className="space-y-3">
                      {result.pairs.map((pair, idx) => (
                        <div
                          key={idx}
                          className="rounded-2xl border border-[#E4E7F5] dark:border-[#25305E] bg-[#F8F9FD] dark:bg-[#0D132A] p-4 space-y-3"
                        >
                          {result.pairs.length > 1 && (
                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#7047EB] dark:text-[#C4B5FD]">
                              Item #{idx + 1}
                            </div>
                          )}

                          <div className="rounded-xl bg-white dark:bg-[#131936] border border-[#7047EB]/25 p-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#7047EB] dark:text-[#C4B5FD]">
                                Question
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCopy(pair.question, `q-${idx}`)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#7047EB] dark:text-slate-400 dark:hover:text-[#C4B5FD] cursor-pointer"
                              >
                                {copiedKey === `q-${idx}` ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-500" /> Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" /> Copy Question
                                  </>
                                )}
                              </button>
                            </div>
                            <p className="text-xs sm:text-sm text-[#10152B] dark:text-white whitespace-pre-wrap leading-relaxed">
                              {pair.question || '—'}
                            </p>
                          </div>

                          <div className="rounded-xl bg-white dark:bg-[#131936] border border-[#19B8A6]/30 p-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#0F9486] dark:text-[#5EEAD4]">
                                Answer
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCopy(pair.answer, `a-${idx}`)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#0F9486] dark:text-slate-400 dark:hover:text-[#5EEAD4] cursor-pointer"
                              >
                                {copiedKey === `a-${idx}` ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-500" /> Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" /> Copy Answer
                                  </>
                                )}
                              </button>
                            </div>
                            <p className="text-xs sm:text-sm text-[#10152B] dark:text-white whitespace-pre-wrap leading-relaxed">
                              {pair.answer || '—'}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleSendToAnswerChecker(pair)}
                              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white sv-gradient-bg hover:opacity-95 transition cursor-pointer shadow-xs"
                            >
                              Verify in AI Answer Checker
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveToNotebook(pair, idx, result.pairs.length)}
                              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] text-slate-700 dark:text-slate-200 hover:border-[#7047EB]/50 transition cursor-pointer"
                            >
                              <BookmarkPlus className="w-3.5 h-3.5 text-[#7047EB] dark:text-[#C4B5FD]" />
                              Save to Notebook
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-[#E4E7F5] dark:border-[#222B52] bg-[#F8F9FD] dark:bg-[#10152B] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={resetAll}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Clear
          </button>
          <button
            type="button"
            onClick={closeModal}
            className="rounded-lg px-4 py-1.5 text-xs font-bold border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#161E40] text-slate-700 dark:text-slate-200 hover:border-[#7047EB]/50 transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Text — Paste Question and Answer separately or auto-separate pasted text"
        className={
          className ||
          `inline-flex items-center gap-1.5 rounded-lg ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
          } font-bold border border-[#7047EB]/35 bg-[#7047EB]/10 dark:bg-[#7047EB]/20 text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/18 transition cursor-pointer shrink-0`
        }
      >
        <FileText className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>
      {typeof document !== 'undefined' && modalContent
        ? createPortal(modalContent, document.body)
        : null}
    </>
  );
};
