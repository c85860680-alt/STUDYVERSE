import React, { useState } from 'react';
import {
  CheckSquare,
  FileText,
  Headphones,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { apiPost } from '../../lib/api';
import { makeNotebookId } from '../../lib/notebookStore';
import type { LanguageCode } from '../../types/studyverse';
import type {
  NotebookArtifact,
  NotebookSource,
  SourceType,
  StudioArtifactKind,
} from '../../types/notebook';

type InputMode = 'selected' | 'upload' | 'paste' | 'url';

interface StudioGenerateModalProps {
  toolKind: Exclude<StudioArtifactKind, 'note'>;
  toolLabel: string;
  toolDesc: string;
  toolGrad: string;
  selectedSources: NotebookSource[];
  language: LanguageCode;
  onClose: () => void;
  onSourceAdded?: (source: NotebookSource) => void;
  onGenerated: (artifact: NotebookArtifact, addedSource?: NotebookSource) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export const StudioGenerateModal: React.FC<StudioGenerateModalProps> = ({
  toolKind,
  toolLabel,
  toolDesc,
  toolGrad,
  selectedSources,
  language,
  onClose,
  onSourceAdded,
  onGenerated,
}) => {
  const [mode, setMode] = useState<InputMode>(selectedSources.length > 0 ? 'selected' : 'upload');
  const [file, setFile] = useState<File | null>(null);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [itemCount, setItemCount] = useState<number>(toolKind === 'quiz' ? 6 : 8);
  const [saveToSources, setSaveToSources] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [error, setError] = useState('');

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setFile(f);
    setError('');
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    let targetSources: NotebookSource[] = [];
    let pendingSourceToSave: NotebookSource | undefined;

    try {
      setBusy(true);

      if (mode === 'selected') {
        if (!selectedSources.length) {
          setError('No notebook sources are selected. Upload a file, paste text, or enter a URL instead.');
          setBusy(false);
          return;
        }
        targetSources = selectedSources;
      } else if (mode === 'upload') {
        if (!file) {
          setError('Please choose a PDF, TXT/MD, image, or audio file to analyze.');
          setBusy(false);
          return;
        }
        setStatusText('Reading and analyzing your uploaded file...');
        const lower = file.name.toLowerCase();
        let kind: SourceType = 'text';
        let extractRes: { title: string; content: string; summary: string; keyTopics: string[] };

        if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv')) {
          const text = await file.text();
          kind = 'text';
          extractRes = await apiPost('/api/notebook/extract-source', {
            kind: 'text',
            title: file.name,
            content: text,
            language,
          });
        } else if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
          const base64Data = await readFileAsBase64(file);
          kind = 'pdf';
          extractRes = await apiPost('/api/notebook/extract-source', {
            kind: 'pdf',
            title: file.name,
            base64Data,
            mimeType: 'application/pdf',
            language,
          });
        } else if (file.type.startsWith('image/')) {
          const base64Data = await readFileAsBase64(file);
          kind = 'image';
          extractRes = await apiPost('/api/notebook/extract-source', {
            kind: 'image',
            title: file.name,
            base64Data,
            mimeType: file.type,
            language,
          });
        } else if (file.type.startsWith('audio/')) {
          const base64Data = await readFileAsBase64(file);
          kind = 'audio';
          extractRes = await apiPost('/api/notebook/extract-source', {
            kind: 'audio',
            title: file.name,
            base64Data,
            mimeType: file.type,
            language,
          });
        } else {
          setError('Supported formats: PDF, TXT, MD, CSV, PNG/JPG/WEBP images, and MP3/WAV/M4A/WEBM audio.');
          setBusy(false);
          return;
        }

        const newSource: NotebookSource = {
          id: makeNotebookId('src'),
          title: extractRes.title,
          type: kind,
          content: extractRes.content,
          summary: extractRes.summary,
          keyTopics: extractRes.keyTopics,
          selected: true,
          createdAtMs: Date.now(),
        };
        if (saveToSources) pendingSourceToSave = newSource;
        targetSources = [newSource];
      } else if (mode === 'paste') {
        if (pasteText.trim().length < 15) {
          setError('Please paste at least a short sentence of content to analyze.');
          setBusy(false);
          return;
        }
        setStatusText('Analyzing your pasted content...');
        const extractRes = await apiPost<{ title: string; content: string; summary: string; keyTopics: string[] }>(
          '/api/notebook/extract-source',
          {
            kind: 'text',
            title: pasteTitle.trim() || undefined,
            content: pasteText.trim(),
            language,
          }
        );
        const newSource: NotebookSource = {
          id: makeNotebookId('src'),
          title: extractRes.title,
          type: 'text',
          content: extractRes.content,
          summary: extractRes.summary,
          keyTopics: extractRes.keyTopics,
          selected: true,
          createdAtMs: Date.now(),
        };
        if (saveToSources) pendingSourceToSave = newSource;
        targetSources = [newSource];
      } else if (mode === 'url') {
        const target = urlInput.trim();
        if (!/^https?:\/\/\S+$/i.test(target)) {
          setError('Please enter a valid URL starting with https:// or http://');
          setBusy(false);
          return;
        }
        setStatusText('Reading and analyzing the webpage...');
        const extractRes = await apiPost<{ title: string; content: string; summary: string; keyTopics: string[] }>(
          '/api/notebook/extract-source',
          { kind: 'url', url: target, language }
        );
        const newSource: NotebookSource = {
          id: makeNotebookId('src'),
          title: extractRes.title,
          type: 'url',
          url: target,
          content: extractRes.content,
          summary: extractRes.summary,
          keyTopics: extractRes.keyTopics,
          selected: true,
          createdAtMs: Date.now(),
        };
        if (saveToSources) pendingSourceToSave = newSource;
        targetSources = [newSource];
      }

      setStatusText(`Creating your ${toolLabel} from that content...`);
      const res = await apiPost<{
        title: string;
        kind: StudioArtifactKind;
        content: string;
        mindMap?: NotebookArtifact['mindMap'];
        flashcards?: NotebookArtifact['flashcards'];
        quiz?: NotebookArtifact['quiz'];
        tableData?: NotebookArtifact['tableData'];
      }>('/api/notebook/studio', {
        type: toolKind,
        sources: targetSources.map((s) => ({ id: s.id, title: s.title, type: s.type, content: s.content })),
        customPrompt: customPrompt.trim(),
        language,
        count: toolKind === 'flashcards' || toolKind === 'quiz' ? itemCount : undefined,
      });

      const artifact: NotebookArtifact = {
        id: makeNotebookId('art'),
        kind: res.kind || toolKind,
        title: res.title,
        content: res.content || '',
        mindMap: res.mindMap,
        flashcards: res.flashcards,
        quiz: res.quiz,
        tableData: res.tableData,
        createdAtMs: Date.now(),
      };
      onGenerated(artifact, pendingSourceToSave);
      onClose();
    } catch (err) {
      if (pendingSourceToSave && onSourceAdded) {
        onSourceAdded(pendingSourceToSave);
      }
      setError(err instanceof Error ? err.message : `Could not generate ${toolLabel}.`);
    } finally {
      setBusy(false);
      setStatusText('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0F21]/70 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className={`h-1.5 w-full bg-gradient-to-r ${toolGrad} shrink-0`} />

        <div className="px-6 py-4 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className={`sv-squircle-icon w-10 h-10 bg-gradient-to-br ${toolGrad} text-white flex items-center justify-center shadow-md`}>
              <Sparkles className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#10152B] dark:text-white leading-tight">
                Generate {toolLabel}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {toolDesc} · Choose selected sources or upload new content to analyze
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-40"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleGenerate} className="p-6 overflow-y-auto flex-1 space-y-4">
          {/* Input Source Mode Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { id: 'selected' as InputMode, label: `Sources (${selectedSources.length})`, icon: Layers },
              { id: 'upload' as InputMode, label: 'Upload File', icon: Upload },
              { id: 'paste' as InputMode, label: 'Paste Text', icon: FileText },
              { id: 'url' as InputMode, label: 'Website URL', icon: Link2 },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                disabled={busy}
                onClick={() => { setMode(tab.id); setError(''); }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-bold border transition cursor-pointer ${
                  mode === tab.id
                    ? `bg-gradient-to-r ${toolGrad} text-white border-transparent shadow-sm`
                    : 'bg-[#F5F6FC] dark:bg-[#0B0F21] text-slate-600 dark:text-slate-300 border-[#E4E7F5] dark:border-[#222B52] hover:border-[#7047EB]/50'
                }`}
              >
                <tab.icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            ))}
          </div>

          {mode === 'selected' && (
            <div className="rounded-2xl bg-[#F5F6FC] dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52] p-4 space-y-2">
              {selectedSources.length > 0 ? (
                <>
                  <p className="text-xs font-bold text-[#10152B] dark:text-white">
                    Will analyze these {selectedSources.length} checked source{selectedSources.length === 1 ? '' : 's'}:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedSources.map((s) => (
                      <span key={s.id} className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] text-slate-700 dark:text-slate-200 truncate max-w-[200px]">
                        {s.title}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No sources are selected in the left panel yet. Switch to <strong>Upload File</strong>, <strong>Paste Text</strong>, or <strong>Website URL</strong> above to analyze new content directly!
                </p>
              )}
            </div>
          )}

          {mode === 'upload' && (
            <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#7047EB]/40 bg-[#F5F6FC] dark:bg-[#0B0F21] p-7 text-center cursor-pointer hover:border-[#7047EB] transition">
              <div className={`sv-squircle-icon w-12 h-12 bg-gradient-to-br ${toolGrad} text-white flex items-center justify-center shadow-md mb-2.5`}>
                <Upload className="w-5 h-5" />
              </div>
              {file ? (
                <>
                  <p className="text-sm font-bold text-[#10152B] dark:text-white truncate max-w-full px-2">
                    {file.name}
                  </p>
                  <p className="text-[11px] text-[#19B8A6] font-semibold mt-0.5">
                    Ready to analyze · Click to change file
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-bold text-[#10152B] dark:text-white">
                    Upload content to analyze
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    PDF, TXT, MD, CSV, Image/Notes Photo (OCR), or Audio
                  </p>
                  <div className="mt-3 flex flex-wrap justify-center gap-3 text-[11px] font-semibold text-slate-500">
                    <span className="inline-flex items-center gap-1"><FileText className="w-3.5 h-3.5 text-[#3978F6]" /> PDF</span>
                    <span className="inline-flex items-center gap-1"><ImageIcon className="w-3.5 h-3.5 text-[#E83E8C]" /> Photo/OCR</span>
                    <span className="inline-flex items-center gap-1"><Headphones className="w-3.5 h-3.5 text-[#19B8A6]" /> Audio</span>
                  </div>
                </>
              )}
              <input
                type="file"
                disabled={busy}
                onChange={handleFilePick}
                accept=".pdf,.txt,.md,.csv,image/png,image/jpeg,image/webp,audio/mp3,audio/mpeg,audio/wav,audio/webm,audio/ogg,audio/m4a"
                className="hidden"
              />
            </label>
          )}

          {mode === 'paste' && (
            <div className="space-y-3">
              <input
                type="text"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                placeholder="Optional title (e.g., Biology Chapter 5)"
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2 text-xs sm:text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
              />
              <textarea
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Paste your chapter, notes, article, or transcript to analyze..."
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-xs sm:text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
              />
            </div>
          )}

          {mode === 'url' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Website / Article URL
              </label>
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://en.wikipedia.org/wiki/Cell_division"
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-xs sm:text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
              />
            </div>
          )}

          {mode !== 'selected' && (
            <button
              type="button"
              onClick={() => setSaveToSources(!saveToSources)}
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              {saveToSources
                ? <CheckSquare className="w-4 h-4 text-[#7047EB] dark:text-[#C4B5FD]" />
                : <Square className="w-4 h-4 text-slate-400" />}
              Also add this uploaded content to notebook Sources
            </button>
          )}

          {(toolKind === 'flashcards' || toolKind === 'quiz') && (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                How many {toolKind === 'flashcards' ? 'flashcards' : 'quiz questions'} do you want to make?
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {(toolKind === 'flashcards' ? [3, 5, 8, 10, 15, 20] : [3, 5, 6, 10, 15]).map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={busy}
                    onClick={() => setItemCount(n)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer tabular-nums ${
                      itemCount === n
                        ? `bg-gradient-to-r ${toolGrad} text-white border-transparent`
                        : 'bg-[#F5F6FC] dark:bg-[#0B0F21] text-slate-700 dark:text-slate-200 border-[#E4E7F5] dark:border-[#222B52] hover:border-[#7047EB]/50'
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
                    max={toolKind === 'flashcards' ? 30 : 25}
                    disabled={busy}
                    value={itemCount}
                    onChange={(e) =>
                      setItemCount(
                        Math.max(1, Math.min(toolKind === 'flashcards' ? 30 : 25, Number(e.target.value) || 1))
                      )
                    }
                    className="w-16 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2 py-1.5 text-xs font-bold text-[#10152B] dark:text-white tabular-nums"
                  />
                  <span className="text-[11px] text-slate-400">
                    (1–{toolKind === 'flashcards' ? 30 : 25})
                  </span>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Optional Focus / Instructions
            </label>
            <input
              type="text"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder={`e.g., Focus on key definitions and formulas for ${toolLabel}`}
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2 text-xs sm:text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
            />
          </div>

          {busy && statusText && (
            <div className="rounded-xl bg-[#7047EB]/10 dark:bg-[#7047EB]/25 px-4 py-2.5 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              {statusText}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-900/25 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-xl px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-gradient-to-r ${toolGrad} hover:opacity-95 disabled:opacity-60 shadow-md cursor-pointer`}
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {busy ? 'Analyzing...' : `Analyze & Create ${toolLabel}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
