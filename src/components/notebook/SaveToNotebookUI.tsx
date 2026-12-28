import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  Check,
  FileText,
  NotebookPen,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  useNotebookBridge,
  type SaveToNotebookDraft,
} from '../../context/NotebookBridgeContext';
import { makeNotebookId } from '../../lib/notebookStore';

/* =========================================================================
 * Reusable "Save in Notebook" Button
 * ========================================================================= */
export const SaveToNotebookButton: React.FC<{
  draft: SaveToNotebookDraft;
  label?: string;
  compact?: boolean;
  className?: string;
}> = ({ draft, label = 'Save this in my Notebook', compact = false, className = '' }) => {
  const { openSaveModal } = useNotebookBridge();
  return (
    <button
      type="button"
      onClick={() => openSaveModal(draft)}
      title="Save directly into a STUDYVERSE Notebook"
      className={`inline-flex items-center gap-1.5 rounded-xl font-bold transition cursor-pointer shrink-0 ${
        compact
          ? 'text-xs px-2.5 py-1.5 text-[#7047EB] dark:text-[#C4B5FD] bg-[#7047EB]/10 hover:bg-[#7047EB]/20'
          : 'text-xs px-3 py-2 text-white bg-gradient-to-r from-[#7047EB] to-[#19B8A6] hover:opacity-95 shadow-xs'
      } ${className}`}
    >
      <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </button>
  );
};

/* =========================================================================
 * Global Save-in-Notebook Modal
 * ========================================================================= */
export const SaveToNotebookModal: React.FC = () => {
  const {
    notebooks,
    activeNotebookId,
    saveModalDraft,
    closeSaveModal,
    saveDraftToNotebook,
  } = useNotebookBridge();

  const [targetId, setTargetId] = useState<string>('__new__');
  const [newNbTitle, setNewNbTitle] = useState('');
  const [itemTitle, setItemTitle] = useState('');
  const [itemContent, setItemContent] = useState('');
  const [saveAs, setSaveAs] = useState<'source' | 'note' | 'both'>('both');

  useEffect(() => {
    if (!saveModalDraft) return;
    setTargetId(activeNotebookId || notebooks[0]?.id || '__new__');
    setItemTitle(saveModalDraft.title || 'Saved Study Item');
    setItemContent(saveModalDraft.content || '');
    setNewNbTitle(saveModalDraft.featureLabel ? `${saveModalDraft.featureLabel} Notebook` : 'My Study Notebook');
    setSaveAs(saveModalDraft.saveAs || 'both');
  }, [saveModalDraft, activeNotebookId, notebooks]);

  if (!saveModalDraft) return null;

  const hasStructured = Boolean(
    saveModalDraft.mindMap ||
      saveModalDraft.flashcards?.length ||
      saveModalDraft.quiz?.length ||
      saveModalDraft.tableData
  );

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemTitle.trim()) return;
    saveDraftToNotebook({
      draft: {
        ...saveModalDraft,
        title: itemTitle.trim(),
        content: itemContent,
      },
      notebookId: targetId,
      newNotebookTitle: newNbTitle.trim() || 'My Study Notebook',
      saveAs,
      customTitle: itemTitle.trim(),
    });
    closeSaveModal();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#0B0F21]/70 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] shadow-2xl overflow-hidden">
        <div className="sv-top-stripe h-1 w-full" />
        <div className="px-5 py-4 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl sv-gradient-bg text-white flex items-center justify-center shrink-0">
              <NotebookPen className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-[#10152B] dark:text-white truncate">
                Save this in my Notebook
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {saveModalDraft.featureLabel || 'STUDYVERSE Feature'}
                {hasStructured ? ' · Includes interactive Studio output' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeSaveModal}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#10152B] dark:text-slate-200">
              Choose Notebook
            </label>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2.5 text-sm font-semibold text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB] cursor-pointer"
            >
              {notebooks.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.emoji || '📓'} {nb.title} ({nb.sources.length} src · {nb.artifacts.length} notes)
                </option>
              ))}
              <option value="__new__">+ Create New Notebook</option>
            </select>
          </div>

          {targetId === '__new__' && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#10152B] dark:text-slate-200">
                New Notebook Name
              </label>
              <input
                type="text"
                value={newNbTitle}
                onChange={(e) => setNewNbTitle(e.target.value)}
                placeholder="e.g., Science Chapter 5"
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                required
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#10152B] dark:text-slate-200">
              Item Title
            </label>
            <input
              type="text"
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              placeholder="Title for this saved item"
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#10152B] dark:text-slate-200">
              Save As
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'both' as const, label: 'Source & Note' },
                { id: 'source' as const, label: 'Source Only' },
                { id: 'note' as const, label: 'Studio Note' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSaveAs(opt.id)}
                  className={`py-2 px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    saveAs === opt.id
                      ? 'sv-gradient-bg text-white border-transparent shadow-xs'
                      : 'border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Saving as a Source lets Notebook Chat cite and quiz you on it in any language.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#10152B] dark:text-slate-200">
              Content Preview
            </label>
            <textarea
              rows={4}
              value={itemContent}
              onChange={(e) => setItemContent(e.target.value)}
              placeholder="Write or edit what you want saved into this notebook..."
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-xs text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closeSaveModal}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold text-white sv-gradient-bg hover:opacity-95 shadow-sm cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Save this in my Notebook
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* =========================================================================
 * Toast Confirmation After Saving to Notebook
 * ========================================================================= */
export const SaveToNotebookToast: React.FC = () => {
  const { setRoute } = useApp();
  const { toast, dismissToast, setActiveNotebookId } = useNotebookBridge();

  if (!toast) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[65] max-w-sm rounded-2xl bg-[#10152B] dark:bg-white text-white dark:text-[#10152B] shadow-2xl border border-white/15 dark:border-slate-200 px-4 py-3 flex items-center gap-3">
      <span className="w-7 h-7 rounded-xl bg-[#19B8A6] text-white flex items-center justify-center shrink-0">
        <Check className="w-4 h-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold truncate">{toast.message}</p>
        <button
          type="button"
          onClick={() => {
            setActiveNotebookId(toast.notebookId);
            setRoute('dashboard');
            dismissToast();
          }}
          className="mt-0.5 text-[11px] font-bold text-[#5EEAD4] dark:text-[#7047EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          Open Notebook <ArrowRight className="w-3 h-3" />
        </button>
      </div>
      <button
        type="button"
        onClick={dismissToast}
        className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
        aria-label="Dismiss notification"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

/* =========================================================================
 * Companion Notebook Panel Rendered Beside Any Active Feature
 * ========================================================================= */
export const BesideNotebookPanel: React.FC = () => {
  const { setRoute } = useApp();
  const {
    notebooks,
    activeNotebook,
    setActiveNotebookId,
    createNotebook,
    persistNotebook,
    setBesideOpen,
  } = useNotebookBridge();

  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [tab, setTab] = useState<'notes' | 'sources'>('notes');

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteBody.trim()) return;
    let target = activeNotebook;
    if (!target) {
      target = createNotebook('Quick Study Notebook', '📓');
    }
    const title = noteTitle.trim() || 'Quick Study Note';
    const nextArt = {
      id: makeNotebookId('note'),
      kind: 'note' as const,
      title,
      content: noteBody.trim(),
      createdAtMs: Date.now(),
    };
    const nextSrc = {
      id: makeNotebookId('src'),
      title,
      type: 'note' as const,
      content: noteBody.trim(),
      summary: 'Added from beside-feature quick note.',
      keyTopics: ['Quick Note'],
      selected: true,
      createdAtMs: Date.now(),
    };
    persistNotebook({
      ...target,
      sources: [nextSrc, ...target.sources],
      artifacts: [nextArt, ...target.artifacts],
    });
    setNoteTitle('');
    setNoteBody('');
  };

  const deleteArtifact = (artId: string) => {
    if (!activeNotebook) return;
    persistNotebook({
      ...activeNotebook,
      artifacts: activeNotebook.artifacts.filter((a) => a.id !== artId),
    });
  };

  return (
    <aside className="w-full xl:w-[340px] shrink-0 bg-white dark:bg-[#10152B] border-t xl:border-t-0 xl:border-l border-[#E4E7F5] dark:border-[#222B52] flex flex-col xl:sticky xl:top-[60px] xl:h-[calc(100vh-60px)] max-h-[520px] xl:max-h-none">
      <div className="px-4 py-3 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 text-[#7047EB] dark:text-[#C4B5FD] shrink-0" />
          <span className="text-xs font-extrabold uppercase tracking-wide text-[#10152B] dark:text-white truncate">
            Notebook Beside Feature
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setRoute('dashboard')}
            className="text-[11px] font-bold text-[#7047EB] dark:text-[#C4B5FD] hover:underline px-1.5 py-1 cursor-pointer"
          >
            Full View
          </button>
          <button
            type="button"
            onClick={() => setBesideOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Close notebook panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Notebook Switcher */}
      <div className="p-3 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center gap-2 shrink-0">
        <select
          value={activeNotebook?.id || ''}
          onChange={(e) => setActiveNotebookId(e.target.value || null)}
          className="flex-1 min-w-0 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-1.5 text-xs font-bold text-[#10152B] dark:text-white cursor-pointer"
        >
          {notebooks.length === 0 ? (
            <option value="">No notebooks yet</option>
          ) : (
            notebooks.map((nb) => (
              <option key={nb.id} value={nb.id}>
                {nb.emoji || '📓'} {nb.title}
              </option>
            ))
          )}
        </select>
        <button
          type="button"
          onClick={() => createNotebook('New Study Notebook')}
          className="p-2 rounded-xl sv-gradient-bg text-white shrink-0 cursor-pointer hover:opacity-95"
          title="Create new notebook"
          aria-label="Create new notebook"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Note Composer */}
      <form onSubmit={handleQuickAdd} className="p-3 border-b border-[#E4E7F5] dark:border-[#222B52] space-y-2 shrink-0">
        <input
          type="text"
          value={noteTitle}
          onChange={(e) => setNoteTitle(e.target.value)}
          placeholder="Quick note title..."
          className="w-full rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-1.5 text-xs text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
        />
        <textarea
          rows={2}
          value={noteBody}
          onChange={(e) => setNoteBody(e.target.value)}
          placeholder="Jot notes from this feature right into your notebook..."
          className="w-full rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-1.5 text-xs text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
          required
        />
        <button
          type="submit"
          className="w-full py-1.5 rounded-lg text-xs font-bold text-white sv-gradient-bg hover:opacity-95 cursor-pointer"
        >
          + Save Quick Note
        </button>
      </form>

      {/* Tabs */}
      <div className="grid grid-cols-2 gap-1 p-2 border-b border-[#E4E7F5] dark:border-[#222B52] shrink-0">
        <button
          type="button"
          onClick={() => setTab('notes')}
          className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
            tab === 'notes'
              ? 'bg-[#7047EB]/12 text-[#7047EB] dark:bg-[#7047EB]/25 dark:text-white'
              : 'text-slate-500 hover:bg-[#F5F6FC] dark:hover:bg-white/5'
          }`}
        >
          Notes ({activeNotebook?.artifacts.length || 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('sources')}
          className={`py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
            tab === 'sources'
              ? 'bg-[#7047EB]/12 text-[#7047EB] dark:bg-[#7047EB]/25 dark:text-white'
              : 'text-slate-500 hover:bg-[#F5F6FC] dark:hover:bg-white/5'
          }`}
        >
          Sources ({activeNotebook?.sources.length || 0})
        </button>
      </div>

      {/* Items */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {!activeNotebook ? (
          <div className="text-center py-6 space-y-2">
            <Sparkles className="w-6 h-6 text-[#7047EB] mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create your first notebook to save outputs from any feature.
            </p>
          </div>
        ) : tab === 'notes' ? (
          activeNotebook.artifacts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
              Click <strong>Save this in my Notebook</strong> on any feature to collect notes, quizzes, flashcards & mind maps here.
            </p>
          ) : (
            activeNotebook.artifacts.map((art) => (
              <div
                key={art.id}
                className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-2.5 space-y-1"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#10152B] dark:text-white truncate">{art.title}</div>
                    <div className="text-[10px] font-semibold text-[#7047EB] dark:text-[#C4B5FD] capitalize">
                      {art.kind.replace(/_/g, ' ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteArtifact(art.id)}
                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                    aria-label="Delete saved note"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                {art.content && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-3 whitespace-pre-wrap">
                    {art.content}
                  </p>
                )}
              </div>
            ))
          )
        ) : activeNotebook.sources.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
            No sources yet. Save PDFs, notes, or chat answers as sources to cite them in Notebook Chat.
          </p>
        ) : (
          activeNotebook.sources.map((src) => (
            <div
              key={src.id}
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-2.5 flex items-start gap-2"
            >
              <FileText className="w-3.5 h-3.5 text-[#19B8A6] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-[#10152B] dark:text-white truncate">{src.title}</div>
                <div className="text-[10px] uppercase text-slate-400">{src.type}</div>
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
};
