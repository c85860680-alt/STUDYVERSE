import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  MessageSquare,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  MindMapNode,
  StudioDataTable,
  StudioFlashcard,
  StudioQuizQuestion,
} from '../../types/notebook';

/* ------------------ Interactive Mind Map Tree ------------------ */
const MindMapBranch: React.FC<{
  node: MindMapNode;
  depth?: number;
  onAskConcept: (concept: string) => void;
}> = ({ node, depth = 0, onAskConcept }) => {
  const [open, setOpen] = useState(depth < 2);
  const hasChildren = Boolean(node.children && node.children.length > 0);
  const colors = [
    'border-[#7047EB]/40 bg-[#7047EB]/10 dark:bg-[#7047EB]/20',
    'border-[#3978F6]/35 bg-[#3978F6]/8 dark:bg-[#3978F6]/15',
    'border-[#19B8A6]/35 bg-[#19B8A6]/8 dark:bg-[#19B8A6]/15',
  ];
  const style = colors[Math.min(depth, colors.length - 1)];

  return (
    <div className={depth > 0 ? 'ml-4 pl-3 border-l-2 border-[#E4E7F5] dark:border-[#222B52] mt-2' : ''}>
      <div className={`rounded-xl border p-3 ${style}`}>
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => (hasChildren ? setOpen(!open) : onAskConcept(node.title))}
            className="flex items-center gap-1.5 text-left flex-1 cursor-pointer"
          >
            {hasChildren && (
              open
                ? <ChevronDown className="w-4 h-4 text-[#7047EB] dark:text-[#C4B5FD] shrink-0" />
                : <ChevronRight className="w-4 h-4 text-[#7047EB] dark:text-[#C4B5FD] shrink-0" />
            )}
            <span className="text-sm font-bold text-[#10152B] dark:text-white">{node.title}</span>
          </button>
          <button
            type="button"
            onClick={() => onAskConcept(`Explain "${node.title}" in detail using my selected sources.`)}
            className="p-1.5 rounded-lg text-[#7047EB] dark:text-[#C4B5FD] hover:bg-white/70 dark:hover:bg-white/10 transition cursor-pointer shrink-0"
            title="Ask chat about this topic"
          >
            <MessageSquare className="w-3.5 h-3.5" />
          </button>
        </div>
        {node.summary && (
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed pl-5">
            {node.summary}
          </p>
        )}
      </div>
      {hasChildren && open && (
        <div className="mt-1">
          {node.children!.map((child, idx) => (
            <MindMapBranch
              key={`${child.title}-${idx}`}
              node={child}
              depth={depth + 1}
              onAskConcept={onAskConcept}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const MindMapView: React.FC<{
  data: MindMapNode;
  onAskConcept: (prompt: string) => void;
}> = ({ data, onAskConcept }) => (
  <div className="space-y-3">
    <p className="text-xs text-slate-500 dark:text-slate-400">
      Click any branch to expand or collapse, or tap the chat icon to explore a concept in depth.
    </p>
    <MindMapBranch node={data} depth={0} onAskConcept={onAskConcept} />
  </div>
);

/* ------------------ Interactive Flashcard Deck ------------------ */
export const StudioFlashcardsView: React.FC<{
  cards: StudioFlashcard[];
  onDeleteCard?: (index: number) => void;
}> = ({ cards, onDeleteCard }) => {
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showList, setShowList] = useState(false);

  if (!cards.length) return <p className="text-xs text-slate-500">No flashcards in this deck.</p>;
  const safeIdx = Math.min(idx, cards.length - 1);
  const card = cards[safeIdx];

  const go = (next: number) => {
    setFlipped(false);
    setIdx((next + cards.length) % cards.length);
  };

  const handleDeleteAt = (targetIdx: number) => {
    if (!onDeleteCard) return;
    setFlipped(false);
    setIdx((prev) => Math.max(0, Math.min(prev, cards.length - 2)));
    onDeleteCard(targetIdx);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
        <span>Card {safeIdx + 1} of {cards.length}</span>
        <div className="flex items-center gap-3">
          <span>Tap card to flip</span>
          {onDeleteCard && (
            <button
              type="button"
              onClick={() => setShowList((v) => !v)}
              className="text-[#7047EB] dark:text-[#C4B5FD] hover:underline cursor-pointer"
            >
              {showList ? 'Hide List' : `Manage (${cards.length})`}
            </button>
          )}
        </div>
      </div>

      <div className="sv-perspective h-56 w-full">
        <button
          type="button"
          onClick={() => setFlipped(!flipped)}
          className={`sv-flip-inner w-full h-full cursor-pointer text-left ${flipped ? 'is-flipped' : ''}`}
        >
          <div className="sv-flip-face rounded-2xl sv-gradient-bg p-6 text-white flex flex-col justify-between shadow-lg">
            <span className="text-[11px] font-bold uppercase tracking-wider opacity-85">Question</span>
            <p className="text-base sm:text-lg font-bold leading-snug">{card.front}</p>
            <span className="text-[11px] opacity-80">Click to reveal answer</span>
          </div>
          <div className="sv-flip-face sv-flip-back rounded-2xl bg-gradient-to-br from-[#19B8A6] to-[#3978F6] p-6 text-white flex flex-col justify-between shadow-lg">
            <span className="text-[11px] font-bold uppercase tracking-wider opacity-85">Answer</span>
            <p className="text-sm sm:text-base font-semibold leading-relaxed">{card.back}</p>
            <span className="text-[11px] opacity-80">Click to flip back</span>
          </div>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => go(safeIdx - 1)}
          className="inline-flex items-center gap-1 rounded-xl px-4 py-2 text-xs font-bold border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] text-[#10152B] dark:text-white hover:border-[#7047EB]/50 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" /> Prev
        </button>
        <button
          type="button"
          onClick={() => { setFlipped(false); setIdx(0); }}
          className="p-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] text-slate-500 hover:text-[#7047EB] cursor-pointer"
          title="Restart deck"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => go(safeIdx + 1)}
          className="inline-flex items-center gap-1 rounded-xl px-4 py-2 text-xs font-bold text-white sv-gradient-bg hover:opacity-95 cursor-pointer"
        >
          Next <ChevronRight className="w-4 h-4" />
        </button>
        {onDeleteCard && (
          <button
            type="button"
            onClick={() => handleDeleteAt(safeIdx)}
            className="inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-bold border border-rose-200 dark:border-rose-800/70 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Card
          </button>
        )}
      </div>

      {onDeleteCard && showList && (
        <ul className="divide-y divide-[#E4E7F5] dark:divide-[#222B52] rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] max-h-60 overflow-y-auto">
          {cards.map((c, ci) => (
            <li key={`${c.front}-${ci}`} className="px-4 py-2.5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => { setIdx(ci); setFlipped(false); }}
                className="text-left min-w-0 flex-1 cursor-pointer"
              >
                <div className="text-xs font-bold text-[#10152B] dark:text-white truncate">{ci + 1}. {c.front}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{c.back}</div>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteAt(ci)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/30 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3 h-3" /> Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/* ------------------ Interactive Quiz Runner ------------------ */
export const StudioQuizView: React.FC<{ questions: StudioQuizQuestion[] }> = ({ questions }) => {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const answeredCount = Object.keys(answers).length;
  const correctCount = questions.filter((q, i) => answers[i] === q.correctAnswer).length;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between rounded-xl bg-[#7047EB]/8 dark:bg-[#7047EB]/20 px-4 py-2.5 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD]">
        <span className="tabular-nums">Answered: {answeredCount}/{questions.length}</span>
        <span className="tabular-nums">Score: {correctCount}/{questions.length}</span>
      </div>

      {questions.map((q, qi) => {
        const chosen = answers[qi];
        const isAnswered = chosen !== undefined;
        const isCorrect = chosen === q.correctAnswer;
        return (
          <div key={qi} className="rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-4 space-y-3">
            <p className="text-sm font-bold text-[#10152B] dark:text-white">
              {qi + 1}. {q.question}
            </p>
            <div className="space-y-2">
              {q.options.map((opt) => {
                const picked = chosen === opt;
                const rightOpt = opt === q.correctAnswer;
                let cls = 'bg-white dark:bg-[#131936] border-[#E4E7F5] dark:border-[#222B52] text-[#10152B] dark:text-slate-100 hover:border-[#7047EB]/60';
                if (isAnswered) {
                  if (rightOpt) cls = 'bg-emerald-50 dark:bg-emerald-900/30 border-emerald-500 text-emerald-900 dark:text-emerald-200';
                  else if (picked) cls = 'bg-rose-50 dark:bg-rose-900/30 border-rose-500 text-rose-900 dark:text-rose-200';
                }
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={isAnswered}
                    onClick={() => setAnswers((prev) => ({ ...prev, [qi]: opt }))}
                    className={`w-full text-left rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-medium transition flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default ${cls}`}
                  >
                    <span>{opt}</span>
                    {isAnswered && rightOpt && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                    {isAnswered && picked && !rightOpt && <XCircle className="w-4 h-4 text-rose-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
            {isAnswered && (
              <p className={`text-xs leading-relaxed pt-1 ${isCorrect ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-600 dark:text-slate-300'}`}>
                <strong>{isCorrect ? 'Correct!' : `Correct answer: ${q.correctAnswer}.`}</strong> {q.explanation}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
};

/* ------------------ Structured Data Table View ------------------ */
export const StudioDataTableView: React.FC<{ data: StudioDataTable }> = ({ data }) => {
  const [copied, setCopied] = useState(false);

  const copyCsv = () => {
    const csv = [data.columns, ...(data.rows || [])]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    void navigator.clipboard?.writeText(csv);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={copyCsv}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold border border-[#E4E7F5] dark:border-[#222B52] text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/10 cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
          {copied ? 'Copied CSV' : 'Copy CSV'}
        </button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-[#E4E7F5] dark:border-[#222B52]">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-[#7047EB]/10 dark:bg-[#7047EB]/25 text-[#10152B] dark:text-white">
              {data.columns.map((col, i) => (
                <th key={i} className="px-3.5 py-2.5 font-bold whitespace-nowrap border-b border-[#E4E7F5] dark:border-[#222B52]">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E7F5] dark:divide-[#222B52] bg-white dark:bg-[#131936]">
            {(data.rows || []).map((row, ri) => (
              <tr key={ri} className="hover:bg-[#F5F6FC] dark:hover:bg-white/5">
                {row.map((cell, ci) => (
                  <td key={ci} className="px-3.5 py-2.5 text-slate-700 dark:text-slate-200 align-top">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
