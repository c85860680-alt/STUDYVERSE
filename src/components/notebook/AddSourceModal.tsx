import React, { useState } from 'react';
import {
  FileText,
  Globe,
  Headphones,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { apiPost } from '../../lib/api';
import { makeNotebookId } from '../../lib/notebookStore';
import type { LanguageCode } from '../../types/studyverse';
import type { NotebookSource, SourceType } from '../../types/notebook';

type Tab = 'upload' | 'url' | 'text' | 'discover';

interface AddSourceModalProps {
  initialTab?: Tab;
  language: LanguageCode;
  onClose: () => void;
  onAdd: (source: NotebookSource) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export const AddSourceModal: React.FC<AddSourceModalProps> = ({
  initialTab = 'upload',
  language,
  onClose,
  onAdd,
}) => {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [title, setTitle] = useState('');
  const [textContent, setTextContent] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverResults, setDiscoverResults] = useState<{ overview: string; sources: Array<{ url: string; title: string }> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [importingUrl, setImportingUrl] = useState('');
  const [error, setError] = useState('');

  const finishAdd = (
    data: { title: string; content: string; summary: string; keyTopics: string[] },
    type: SourceType,
    url?: string
  ) => {
    onAdd({
      id: makeNotebookId('src'),
      title: data.title,
      type,
      url,
      content: data.content,
      summary: data.summary,
      keyTopics: data.keyTopics,
      selected: true,
      createdAtMs: Date.now(),
    });
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv')) {
        const text = await file.text();
        const res = await apiPost<{ title: string; content: string; summary: string; keyTopics: string[] }>(
          '/api/notebook/extract-source',
          { kind: 'text', title: file.name, content: text, language }
        );
        finishAdd(res, 'text');
      } else if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
        const base64Data = await readFileAsBase64(file);
        const res = await apiPost<{ title: string; content: string; summary: string; keyTopics: string[] }>(
          '/api/notebook/extract-source',
          { kind: 'pdf', title: file.name, base64Data, mimeType: 'application/pdf', language }
        );
        finishAdd(res, 'pdf');
      } else if (file.type.startsWith('image/')) {
        const base64Data = await readFileAsBase64(file);
        const res = await apiPost<{ title: string; content: string; summary: string; keyTopics: string[] }>(
          '/api/notebook/extract-source',
          { kind: 'image', title: file.name, base64Data, mimeType: file.type, language }
        );
        finishAdd(res, 'image');
      } else if (file.type.startsWith('audio/')) {
        const base64Data = await readFileAsBase64(file);
        const res = await apiPost<{ title: string; content: string; summary: string; keyTopics: string[] }>(
          '/api/notebook/extract-source',
          { kind: 'audio', title: file.name, base64Data, mimeType: file.type, language }
        );
        finishAdd(res, 'audio');
      } else {
        setError('Supported formats: PDF, TXT, MD, CSV, PNG/JPG/WEBP images, and MP3/WAV/M4A/WEBM audio.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process file.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (textContent.trim().length < 10) {
      setError('Paste at least a short sentence or paragraph.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost<{ title: string; content: string; summary: string; keyTopics: string[] }>(
        '/api/notebook/extract-source',
        { kind: 'text', title: title.trim() || undefined, content: textContent, language }
      );
      finishAdd(res, 'text');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add pasted text.');
    } finally {
      setBusy(false);
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const target = urlInput.trim();
    if (!/^https?:\/\/\S+$/i.test(target)) {
      setError('Please enter a full URL starting with https:// or http://');
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost<{ title: string; content: string; summary: string; keyTopics: string[] }>(
        '/api/notebook/extract-source',
        { kind: 'url', title: title.trim() || undefined, url: target, language }
      );
      finishAdd(res, 'url', target);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that website URL.');
    } finally {
      setBusy(false);
    }
  };

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (discoverQuery.trim().length < 3) {
      setError('Enter a topic to search the web.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiPost<{ overview: string; sources: Array<{ url: string; title: string }> }>(
        '/api/notebook/discover-sources',
        { query: discoverQuery, language }
      );
      setDiscoverResults(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Discovery search failed.');
    } finally {
      setBusy(false);
    }
  };

  const importDiscovered = async (src: { url: string; title: string }) => {
    setError('');
    setImportingUrl(src.url);
    try {
      const res = await apiPost<{ title: string; content: string; summary: string; keyTopics: string[] }>(
        '/api/notebook/extract-source',
        { kind: 'url', title: src.title, url: src.url, language }
      );
      onAdd({
        id: makeNotebookId('src'),
        title: res.title,
        type: 'url',
        url: src.url,
        content: res.content,
        summary: res.summary,
        keyTopics: res.keyTopics,
        selected: true,
        createdAtMs: Date.now(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import that source.');
    } finally {
      setImportingUrl('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0F21]/70 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="sv-top-stripe h-1 w-full shrink-0" />
        <div className="px-6 py-4 flex items-center justify-between border-b border-[#E4E7F5] dark:border-[#222B52]">
          <div>
            <h2 className="text-lg font-extrabold text-[#10152B] dark:text-white">Add Sources</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ground your notebook chat, Audio Overview, Mind Map, and Study Guides in your own material.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-4 flex flex-wrap gap-2">
          {[
            { id: 'upload' as Tab, label: 'Upload File', icon: Upload },
            { id: 'url' as Tab, label: 'Website URL', icon: Link2 },
            { id: 'text' as Tab, label: 'Copied Text', icon: FileText },
            { id: 'discover' as Tab, label: 'Discover Web', icon: Globe },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => { setTab(item.id); setError(''); }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                tab === item.id
                  ? 'sv-gradient-bg text-white shadow-sm'
                  : 'bg-[#F5F6FC] dark:bg-[#0B0F21] text-slate-600 dark:text-slate-300 hover:border-[#7047EB]/40 border border-[#E4E7F5] dark:border-[#222B52]'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          ))}
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {tab === 'upload' && (
            <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#7047EB]/40 bg-[#F5F6FC] dark:bg-[#0B0F21] p-10 text-center cursor-pointer hover:border-[#7047EB] transition">
              {busy ? (
                <>
                  <Loader2 className="w-9 h-9 text-[#7047EB] animate-spin mb-3" />
                  <p className="text-sm font-bold text-[#10152B] dark:text-white">Extracting &amp; building Source Guide...</p>
                  <p className="text-xs text-slate-500 mt-1">PDF, images, and audio are transcribed automatically.</p>
                </>
              ) : (
                <>
                  <div className="sv-squircle-icon w-14 h-14 sv-gradient-bg text-white flex items-center justify-center shadow-lg mb-3">
                    <Upload className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-[#10152B] dark:text-white">
                    Click to upload a source file
                  </p>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    Supports PDF, TXT, Markdown, CSV, Images (OCR), and Audio (Transcription)
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1"><FileText className="w-3.5 h-3.5 text-[#3978F6]" /> PDF / Docs</span>
                    <span className="inline-flex items-center gap-1"><ImageIcon className="w-3.5 h-3.5 text-[#E83E8C]" /> Handwritten OCR</span>
                    <span className="inline-flex items-center gap-1"><Headphones className="w-3.5 h-3.5 text-[#19B8A6]" /> Audio Notes</span>
                  </div>
                </>
              )}
              <input
                type="file"
                disabled={busy}
                onChange={handleFileChange}
                accept=".pdf,.txt,.md,.csv,image/png,image/jpeg,image/webp,audio/mp3,audio/mpeg,audio/wav,audio/webm,audio/ogg,audio/m4a"
                className="hidden"
              />
            </label>
          )}

          {tab === 'url' && (
            <form onSubmit={handleUrlSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Website / Article URL</label>
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://en.wikipedia.org/wiki/Photosynthesis"
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Optional Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Custom label for this source"
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white sv-gradient-bg hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                {busy ? 'Reading webpage...' : 'Insert Website Source'}
              </button>
            </form>
          )}

          {tab === 'text' && (
            <form onSubmit={handlePasteSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Source Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Chapter 4 Lecture Notes"
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">Paste Text Content</label>
                <textarea
                  rows={7}
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  placeholder="Paste notes, textbook excerpts, research articles, or transcripts here..."
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-3 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white sv-gradient-bg hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                {busy ? 'Adding source...' : 'Insert Text Source'}
              </button>
            </form>
          )}

          {tab === 'discover' && (
            <div className="space-y-4">
              <form onSubmit={handleDiscover} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={discoverQuery}
                    onChange={(e) => setDiscoverQuery(e.target.value)}
                    placeholder="What topic are you researching?"
                    className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] pl-9 pr-3 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl px-4 py-2.5 text-sm font-bold text-white sv-guest-btn hover:opacity-95 disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Discover'}
                </button>
              </form>

              {discoverResults && (
                <div className="space-y-3">
                  {discoverResults.overview && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-3">
                      {discoverResults.overview}
                    </p>
                  )}
                  <div className="space-y-2">
                    {discoverResults.sources.map((src) => (
                      <div
                        key={src.url}
                        className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-[#10152B] dark:text-white truncate">{src.title}</div>
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] text-[#3978F6] hover:underline truncate block"
                          >
                            {src.url}
                          </a>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(importingUrl)}
                          onClick={() => void importDiscovered(src)}
                          className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white sv-gradient-bg hover:opacity-95 disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          {importingUrl === src.url ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                          Import
                        </button>
                      </div>
                    ))}
                    {discoverResults.sources.length === 0 && (
                      <p className="text-xs text-slate-500">No web links returned. Try a broader topic.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-900/25 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
