import React, { useState } from 'react';
import { Plus, RefreshCw, Trash2, Wifi, WifiOff } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SUBJECTS } from '../../data/catalog';
import { PWAInstallButton, useOnlineStatus } from '../../components/PWAControls';
import { MarkdownView } from '../../components/MarkdownView';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import { StudyFileUploadButton } from '../../components/FileUploadButton';
import { ImageToTextBar } from '../../components/ImageToTextBar';
import { CursorClickLoader } from '../../components/Brand';

export const OfflineModePage: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { notes, flashcards, language, pendingSync, syncing, syncNow, saveNote, deleteNote } = useApp();
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [content, setContent] = useState('');
  const [syncMessage, setSyncMessage] = useState('');
  const [uploadError, setUploadError] = useState('');
  const swSupported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

  const handleSync = async () => {
    const count = await syncNow();
    setSyncMessage(count > 0 ? `Synced ${count} pending change(s) to the cloud.` : 'Everything is already up to date.');
    setTimeout(() => setSyncMessage(''), 3000);
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    await saveNote({ title: title.trim(), subject, source: 'manual', content: content.trim() });
    setTitle('');
    setContent('');
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${isOnline ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'}`}>
            {isOnline ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">Offline Mode</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isOnline ? 'Online' : 'Offline'} · Service Worker {swSupported ? 'enabled' : 'unavailable'} · {pendingSync.length} pending sync
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <PWAInstallButton />
          <button
            onClick={() => void handleSync()}
            disabled={syncing || !isOnline}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-4 py-2 text-xs font-semibold text-[#10152B] dark:text-white disabled:opacity-50 cursor-pointer"
          >
            {syncing ? <CursorClickLoader size="xs" /> : <RefreshCw className="w-4 h-4" />}
            Sync Now
          </button>
        </div>
      </div>

      {syncMessage && <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{syncMessage}</p>}

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Cached Notes</div>
          <div className="mt-1 text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">{notes.length}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Cached Flashcards</div>
          <div className="mt-1 text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">{flashcards.length}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Pending Cloud Sync</div>
          <div className="mt-1 text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">{pendingSync.length}</div>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleAddNote(e)}
        className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Quick Offline Note</h3>
          <StudyFileUploadButton
            compact
            language={language}
            label="Upload File Offline"
            onExtracted={async (res) => {
              setUploadError('');
              const noteTitle = res.title.replace(/\.[^.]+$/, '') || 'Uploaded Note';
              setTitle(noteTitle);
              setContent(res.content);
              await saveNote({ title: noteTitle, subject, source: 'manual', content: res.content });
              setSyncMessage(`Saved "${noteTitle}" to your offline library.`);
              setTimeout(() => setSyncMessage(''), 3500);
            }}
            onError={(msg) => setUploadError(msg)}
          />
        </div>
        {uploadError && <p className="text-xs text-rose-600 dark:text-rose-400">{uploadError}</p>}
        <div className="grid sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Note title"
            className="sm:col-span-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2 text-sm text-[#10152B] dark:text-white"
            required
          />
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2 text-sm text-[#10152B] dark:text-white"
          >
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <ImageToTextBar
          compact
          currentText={content}
          buttonLabel="Upload Image (Auto OCR)"
          onExtractedText={(text, meta) => {
            setUploadError('');
            if (!title.trim()) setTitle(meta.fileName.replace(/\.[^.]+$/, ''));
            setContent(text);
          }}
          onClearText={() => setContent('')}
          onError={(msg) => setUploadError(msg)}
        />
        <textarea
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Write summary notes or drop a photo above to auto-fill text offline..."
          className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm text-[#10152B] dark:text-white"
          required
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Save Note Offline
        </button>
      </form>

      <div className="space-y-3">
        <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Saved Offline Library</h3>
        {notes.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-8 text-center text-sm text-slate-500">
            No saved notes yet. Save summaries from AI Tutor, PDF Upload, Handwriting OCR, or add one above.
          </div>
        ) : (
          notes.map((n) => (
            <div key={n.id} className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-base font-bold text-[#10152B] dark:text-white">{n.title}</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {n.subject} · {n.source} · {new Date(n.createdAtMs).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <SaveToNotebookButton
                    compact
                    draft={{
                      title: n.title,
                      content: n.content,
                      saveAs: 'both',
                      sourceType: 'note',
                      artifactKind: 'note',
                      featureLabel: 'Offline Mode',
                    }}
                  />
                  <button
                    onClick={() => void deleteNote(n.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    aria-label="Delete note"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <MarkdownView content={n.content} className="mt-3" />
            </div>
          ))
        )}
      </div>
    </div>
  );
};
