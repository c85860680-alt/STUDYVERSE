import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Plus,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SUBJECTS } from '../../data/catalog';
import { apiPost } from '../../lib/api';
import { StudyverseSpinner } from '../../components/Brand';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import { StudyFileUploadButton, type ExtractedStudyFile } from '../../components/FileUploadButton';
import { ImageToTextBar } from '../../components/ImageToTextBar';

const COUNT_PRESETS = [3, 5, 8, 10, 15, 20];

export const FlashcardsPage: React.FC = () => {
  const { flashcards, language, saveFlashcard, updateFlashcard, deleteFlashcard, recordStudyActivity } = useApp();
  const [deckFilter, setDeckFilter] = useState('All');
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Create single card form
  const [showCreate, setShowCreate] = useState(false);
  const [deck, setDeck] = useState('Exam Revision');
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');

  // AI Generate batch panel ("how many we want to make")
  const [showGenerate, setShowGenerate] = useState(false);
  const [genDeck, setGenDeck] = useState('Exam Revision');
  const [genSubject, setGenSubject] = useState(SUBJECTS[0]);
  const [genCount, setGenCount] = useState(8);
  const [genNotes, setGenNotes] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');

  // Manage & Delete state
  const [showManage, setShowManage] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmDeleteMode, setConfirmDeleteMode] = useState<'none' | 'deck' | 'selected'>('none');
  const [uploadNotice, setUploadNotice] = useState('');

  const showNotice = (msg: string) => {
    setUploadNotice(msg);
    setTimeout(() => setUploadNotice(''), 5000);
  };

  const decks = useMemo(() => {
    const names = Array.from(new Set(flashcards.map((c) => c.deck)));
    return ['All', ...names];
  }, [flashcards]);

  const activeCards = useMemo(
    () => (deckFilter === 'All' ? flashcards : flashcards.filter((c) => c.deck === deckFilter)),
    [flashcards, deckFilter]
  );

  const safeIdx = activeCards.length ? Math.min(index, activeCards.length - 1) : 0;
  const current = activeCards[safeIdx];
  const masteredCount = activeCards.filter((c) => c.mastered).length;
  const progressPct = activeCards.length ? Math.round((masteredCount / activeCards.length) * 100) : 0;

  const selectedVisibleIds = useMemo(
    () => activeCards.filter((c) => selectedIds.includes(c.id)).map((c) => c.id),
    [activeCards, selectedIds]
  );
  const allVisibleSelected = activeCards.length > 0 && selectedVisibleIds.length === activeCards.length;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    await saveFlashcard({
      deck: deck.trim() || 'General',
      subject,
      front: front.trim(),
      back: back.trim(),
      mastered: false,
      reviewCount: 0,
    });
    setFront('');
    setBack('');
    setShowCreate(false);
    setIndex(0);
    setFlipped(false);
    showNotice('Flashcard added.');
  };

  const handleAiGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = genNotes.trim();
    if (trimmed.length < 15) {
      setGenError('Paste at least a short sentence or upload a file to generate flashcards.');
      return;
    }
    const targetCount = Math.max(1, Math.min(30, Math.round(Number(genCount) || 8)));
    setGenError('');
    setGenerating(true);
    try {
      const res = await apiPost<{
        title?: string;
        flashcards?: Array<{ front: string; back: string }>;
      }>('/api/notebook/studio', {
        type: 'flashcards',
        count: targetCount,
        language,
        sources: [
          {
            id: `fc-src-${Date.now()}`,
            title: genDeck.trim() || 'Study Notes',
            type: 'text',
            content: trimmed.slice(0, 20000),
          },
        ],
      });

      const cards = (res.flashcards || []).slice(0, targetCount);
      if (!cards.length) {
        setGenError('Could not generate flashcards from that text. Try adding more detail.');
        return;
      }

      const finalDeck = genDeck.trim() || (res.title || 'AI Flashcards').slice(0, 40);
      for (const c of cards) {
        await saveFlashcard({
          deck: finalDeck,
          subject: genSubject,
          front: c.front.trim(),
          back: c.back.trim(),
          mastered: false,
          reviewCount: 0,
        });
      }
      setDeckFilter(finalDeck);
      setIndex(0);
      setFlipped(false);
      setShowGenerate(false);
      setGenNotes('');
      showNotice(`Created ${cards.length} flashcard${cards.length === 1 ? '' : 's'} in "${finalDeck}".`);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Failed to generate flashcards.');
    } finally {
      setGenerating(false);
    }
  };

  const step = (delta: number) => {
    if (!activeCards.length) return;
    setFlipped(false);
    setIndex((i) => (i + delta + activeCards.length) % activeCards.length);
  };

  const toggleMastered = async () => {
    if (!current) return;
    await updateFlashcard(current.id, {
      mastered: !current.mastered,
      reviewCount: current.reviewCount + 1,
    });
    if (!current.mastered) void recordStudyActivity(2, 0);
  };

  const handleDeleteOne = async (id: string) => {
    await deleteFlashcard(id);
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    setFlipped(false);
    setIndex((prev) => Math.max(0, Math.min(prev, activeCards.length - 2)));
    showNotice('Deleted flashcard.');
  };

  const handleDeleteDeckOrAll = async () => {
    const targets = activeCards.map((c) => c.id);
    if (!targets.length) return;
    for (const id of targets) {
      await deleteFlashcard(id);
    }
    const deletedLabel = deckFilter === 'All' ? 'all flashcards' : `deck "${deckFilter}"`;
    setSelectedIds((prev) => prev.filter((id) => !targets.includes(id)));
    setDeckFilter('All');
    setIndex(0);
    setFlipped(false);
    setConfirmDeleteMode('none');
    showNotice(`Deleted ${targets.length} card${targets.length === 1 ? '' : 's'} from ${deletedLabel}.`);
  };

  const handleDeleteSelected = async () => {
    if (!selectedVisibleIds.length) return;
    for (const id of selectedVisibleIds) {
      await deleteFlashcard(id);
    }
    const count = selectedVisibleIds.length;
    setSelectedIds((prev) => prev.filter((id) => !selectedVisibleIds.includes(id)));
    setIndex(0);
    setFlipped(false);
    setConfirmDeleteMode('none');
    showNotice(`Deleted ${count} selected flashcard${count === 1 ? '' : 's'}.`);
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setConfirmDeleteMode('none');
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visSet = new Set(activeCards.map((c) => c.id));
      setSelectedIds((prev) => prev.filter((id) => !visSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...activeCards.map((c) => c.id)])));
    }
    setConfirmDeleteMode('none');
  };

  const handleUploadedFile = async (res: ExtractedStudyFile) => {
    const cleanDeck = res.title.replace(/\.[^.]+$/, '').slice(0, 40) || 'Uploaded Deck';
    const raw = res.content.replace(/\r/g, '').trim();
    const maxCount = Math.max(1, Math.min(30, Math.round(Number(genCount) || 8)));
    const pairs: Array<{ front: string; back: string }> = [];

    const qaMatches = raw.matchAll(/Q:\s*([\s\S]+?)\n+A:\s*([\s\S]+?)(?=\n+Q:|$)/gi);
    for (const m of qaMatches) {
      if (m[1]?.trim() && m[2]?.trim()) {
        pairs.push({ front: m[1].trim().slice(0, 300), back: m[2].trim().slice(0, 600) });
      }
      if (pairs.length >= maxCount) break;
    }

    if (pairs.length === 0) {
      const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        const sep = line.includes(' - ') ? ' - ' : line.includes(': ') ? ': ' : '';
        if (sep) {
          const idx = line.indexOf(sep);
          const f = line.slice(0, idx).replace(/^[-*•\d.)\s]+/, '').trim();
          const b = line.slice(idx + sep.length).trim();
          if (f.length >= 2 && b.length >= 2) {
            pairs.push({ front: f.slice(0, 300), back: b.slice(0, 600) });
          }
        }
        if (pairs.length >= maxCount) break;
      }
    }

    if (pairs.length > 0) {
      for (const p of pairs) {
        await saveFlashcard({
          deck: cleanDeck,
          subject,
          front: p.front,
          back: p.back,
          mastered: false,
          reviewCount: 0,
        });
      }
      setDeckFilter(cleanDeck);
      setIndex(0);
      setFlipped(false);
      showNotice(`Created ${pairs.length} flashcard${pairs.length === 1 ? '' : 's'} from ${res.fileName}.`);
    } else {
      setGenDeck(cleanDeck);
      setGenNotes(raw);
      setShowCreate(false);
      setShowGenerate(true);
      showNotice(`Loaded ${res.fileName} — choose how many flashcards to create and click Generate.`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">Flashcards</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {activeCards.length} cards · {masteredCount} mastered ({progressPct}%) · Available offline
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeCards.length > 0 && (
            <SaveToNotebookButton
              label="Save this in my Notebook"
              draft={{
                title: deckFilter === 'All' ? 'Flashcards Deck' : `${deckFilter} Flashcards`,
                content: activeCards.map((c) => `Q: ${c.front}\nA: ${c.back}`).join('\n\n'),
                saveAs: 'both',
                sourceType: 'note',
                artifactKind: 'flashcards',
                flashcards: activeCards.map((c) => ({ front: c.front, back: c.back })),
                featureLabel: 'Flashcards',
              }}
            />
          )}
          <StudyFileUploadButton
            compact
            language={language}
            label="Upload File"
            onExtracted={(res) => void handleUploadedFile(res)}
            onError={(msg) => showNotice(msg)}
          />
          <button
            type="button"
            onClick={() => {
              setShowGenerate((v) => !v);
              setShowCreate(false);
              setGenError('');
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold border transition cursor-pointer ${
              showGenerate
                ? 'border-[#7047EB] bg-[#7047EB]/12 text-[#7047EB] dark:text-[#C4B5FD]'
                : 'border-[#7047EB]/40 text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/10'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            Generate with AI
          </button>
          <button
            type="button"
            onClick={() => {
              setShowCreate((v) => !v);
              setShowGenerate(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Card
          </button>
        </div>
      </div>

      {uploadNotice && (
        <div className="rounded-xl bg-[#7047EB]/10 border border-[#7047EB]/30 px-4 py-2.5 text-xs font-medium text-[#7047EB] dark:text-[#C4B5FD]">
          {uploadNotice}
        </div>
      )}

      {/* Progress Bar */}
      {activeCards.length > 0 && (
        <div className="h-2 rounded-full bg-[#E4E7F5] dark:bg-[#222B52] overflow-hidden">
          <div className="h-full sv-gradient-bg transition-all duration-300" style={{ width: `${progressPct}%` }} />
        </div>
      )}

      {/* Deck Tabs + Delete Deck / Manage Cards Controls */}
      {(decks.length > 1 || activeCards.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {decks.map((d) => {
              const count = d === 'All' ? flashcards.length : flashcards.filter((c) => c.deck === d).length;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setDeckFilter(d);
                    setIndex(0);
                    setFlipped(false);
                    setConfirmDeleteMode('none');
                  }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    deckFilter === d
                      ? 'bg-[#10152B] dark:bg-white text-white dark:text-[#10152B]'
                      : 'bg-white dark:bg-[#131936] text-slate-600 dark:text-slate-300 border border-[#E4E7F5] dark:border-[#222B52]'
                  }`}
                >
                  {d} ({count})
                </button>
              );
            })}
          </div>

          {activeCards.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowManage((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#7047EB]/50 cursor-pointer"
              >
                {showManage ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                Manage Cards ({activeCards.length})
              </button>

              {confirmDeleteMode === 'deck' ? (
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 dark:bg-rose-900/25 border border-rose-300 dark:border-rose-700 px-2.5 py-1">
                  <span className="text-xs font-semibold text-rose-700 dark:text-rose-200">
                    Delete {activeCards.length} card{activeCards.length === 1 ? '' : 's'}?
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteDeckOrAll()}
                    className="rounded-md bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteMode('none')}
                    className="rounded-md px-2 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteMode('deck')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#131936] px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deckFilter === 'All' ? 'Delete All' : 'Delete Deck'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* AI Batch Flashcard Generator with Custom Count */}
      {showGenerate && (
        <form
          onSubmit={(e) => void handleAiGenerate(e)}
          className="rounded-2xl bg-white dark:bg-[#131936] border border-[#7047EB]/35 p-6 space-y-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-[#10152B] dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#7047EB]" />
                Generate Flashcards with AI
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pick exactly how many flashcards to make from your notes or an uploaded PDF, photo, audio, or text file.
              </p>
            </div>
            <StudyFileUploadButton
              compact
              language={language}
              label="Load Notes / PDF"
              onExtracted={(res) => {
                setGenError('');
                setGenDeck(res.title.replace(/\.[^.]+$/, '').slice(0, 40) || 'Uploaded Deck');
                setGenNotes(res.content);
              }}
              onError={(msg) => setGenError(msg)}
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Deck Name</label>
              <input
                type="text"
                value={genDeck}
                onChange={(e) => setGenDeck(e.target.value)}
                placeholder="e.g., Photosynthesis Revision"
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm text-[#10152B] dark:text-white"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Subject</label>
              <select
                value={genSubject}
                onChange={(e) => setGenSubject(e.target.value)}
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm text-[#10152B] dark:text-white"
              >
                {SUBJECTS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              How many flashcards do you want to make?
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {COUNT_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setGenCount(n)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer tabular-nums ${
                    genCount === n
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
                  max={30}
                  value={genCount}
                  onChange={(e) => setGenCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                  className="w-20 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-1.5 text-xs font-bold text-[#10152B] dark:text-white tabular-nums"
                  aria-label="Custom number of flashcards"
                />
                <span className="text-[11px] text-slate-400">(1–30)</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Study Notes / Content
            </label>
            <ImageToTextBar
              currentText={genNotes}
              buttonLabel="Upload Image (Auto OCR)"
              onExtractedText={(text, meta) => {
                setGenError('');
                if (!genDeck.trim()) setGenDeck(meta.fileName.replace(/\.[^.]+$/, '').slice(0, 40) || 'Photo Deck');
                setGenNotes(text);
              }}
              onClearText={() => setGenNotes('')}
              onError={(msg) => setGenError(msg)}
            />
            <textarea
              rows={5}
              value={genNotes}
              onChange={(e) => setGenNotes(e.target.value)}
              placeholder="Paste your chapter notes, drop a photo above to auto-fill text, or click Load Notes / PDF..."
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm text-[#10152B] dark:text-white"
              required
            />
          </div>

          {genError && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{genError}</p>}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>{generating && <StudyverseSpinner size="sm" label={`Creating ${genCount} flashcards...`} />}</div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={generating}
                onClick={() => setShowGenerate(false)}
                className="px-4 py-2 text-sm font-semibold text-slate-500 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-sm font-semibold text-white sv-gradient-bg disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Generate {genCount} Flashcard{genCount === 1 ? '' : 's'}
              </button>
            </div>
          </div>
        </form>
      )}

      {showCreate && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <input
              type="text"
              value={deck}
              onChange={(e) => setDeck(e.target.value)}
              placeholder="Deck name"
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm text-[#10152B] dark:text-white"
              required
            />
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm text-[#10152B] dark:text-white"
            >
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <textarea
            rows={2}
            value={front}
            onChange={(e) => setFront(e.target.value)}
            placeholder="Front (Question, term, or formula)"
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm text-[#10152B] dark:text-white"
            required
          />
          <textarea
            rows={3}
            value={back}
            onChange={(e) => setBack(e.target.value)}
            placeholder="Back (Answer or concise explanation)"
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm text-[#10152B] dark:text-white"
            required
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-sm font-semibold text-slate-500 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl px-5 py-2 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
            >
              Save Card
            </button>
          </div>
        </form>
      )}

      {/* 3D Flip Card Viewer */}
      {!current ? (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-14 text-center">
          <p className="text-base font-bold text-[#10152B] dark:text-white">No flashcards yet</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Generate a custom set with AI or create your first card manually.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setShowGenerate(true)}
              className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold border border-[#7047EB]/50 text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/10 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" /> Generate with AI
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Create First Card
            </button>
          </div>
        </div>
      ) : (
        <div className="max-w-2xl mx-auto space-y-5">
          <div className="sv-perspective h-72 sm:h-80">
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className={`sv-flip-inner w-full h-full text-left cursor-pointer ${flipped ? 'is-flipped' : ''}`}
            >
              {/* Front */}
              <div className="sv-flip-face rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-8 flex flex-col justify-between shadow-sm">
                <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                  <span>{current.deck} · {current.subject}</span>
                  <span>Question ({safeIdx + 1}/{activeCards.length})</span>
                </div>
                <p className="text-xl sm:text-2xl font-bold text-center text-[#10152B] dark:text-white leading-snug">
                  {current.front}
                </p>
                <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-[#7047EB] dark:text-[#A78BFA]">
                  <RotateCw className="w-3.5 h-3.5" /> Tap card to flip
                </div>
              </div>

              {/* Back */}
              <div className="sv-flip-face sv-flip-back rounded-3xl bg-[#10152B] text-white border border-[#222B52] p-8 flex flex-col justify-between shadow-sm">
                <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                  <span>{current.deck} · {current.subject}</span>
                  <span>Answer</span>
                </div>
                <p className="text-lg sm:text-xl font-medium text-center text-white leading-relaxed">
                  {current.back}
                </p>
                <div className="text-center text-xs text-slate-400">Tap to return to question</div>
              </div>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => step(-1)}
                className="p-2.5 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] text-[#10152B] dark:text-white cursor-pointer"
                aria-label="Previous card"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                className="p-2.5 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] text-[#10152B] dark:text-white cursor-pointer"
                aria-label="Next card"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void toggleMastered()}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                  current.mastered
                    ? 'bg-emerald-600 text-white'
                    : 'border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] text-[#10152B] dark:text-white hover:border-emerald-500'
                }`}
              >
                <Check className="w-4 h-4" />
                {current.mastered ? 'Mastered' : 'Mark Mastered'}
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteOne(current.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-white dark:bg-[#131936] px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Card
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manage & Bulk Delete Cards List */}
      {showManage && activeCards.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E4E7F5] dark:border-[#222B52]">
            <button
              type="button"
              onClick={toggleSelectAllVisible}
              className="inline-flex items-center gap-2 text-xs font-bold text-[#10152B] dark:text-white cursor-pointer"
            >
              {allVisibleSelected ? (
                <CheckSquare className="w-4 h-4 text-[#7047EB]" />
              ) : (
                <Square className="w-4 h-4 text-slate-400" />
              )}
              {allVisibleSelected ? 'Deselect All' : `Select All (${activeCards.length})`}
            </button>

            {selectedVisibleIds.length > 0 && (
              confirmDeleteMode === 'selected' ? (
                <div className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 dark:bg-rose-900/25 border border-rose-300 dark:border-rose-700 px-2.5 py-1">
                  <span className="text-xs font-semibold text-rose-700 dark:text-rose-200">
                    Delete {selectedVisibleIds.length} selected?
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSelected()}
                    className="rounded-md bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteMode('none')}
                    className="rounded-md px-2 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteMode('selected')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Selected ({selectedVisibleIds.length})
                </button>
              )
            )}
          </div>

          <ul className="divide-y divide-[#E4E7F5] dark:divide-[#222B52] max-h-96 overflow-y-auto">
            {activeCards.map((c, idx) => {
              const checked = selectedIds.includes(c.id);
              return (
                <li key={c.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleSelectId(c.id)}
                      className="mt-0.5 text-slate-400 hover:text-[#7047EB] cursor-pointer shrink-0"
                      aria-label={checked ? 'Deselect card' : 'Select card'}
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-[#7047EB]" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIndex(idx);
                        setFlipped(false);
                      }}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="text-sm font-bold text-[#10152B] dark:text-white truncate">
                        {c.front}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                        {c.back}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {c.deck} · {c.subject}{c.mastered ? ' · Mastered' : ''}
                      </div>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteOne(c.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800/70 px-2.5 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};
