import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Headphones,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import { apiPost } from '../../lib/api';
import { makeNotebookId } from '../../lib/notebookStore';
import type { LanguageCode } from '../../types/studyverse';
import type { AudioDialogueLine, AudioOverviewData, NotebookSource, SourceType } from '../../types/notebook';

interface AudioOverviewCardProps {
  selectedSources: NotebookSource[];
  language: LanguageCode;
  overview?: AudioOverviewData;
  onSaveOverview: (data: AudioOverviewData) => void;
  onAddSource?: (source: NotebookSource) => void;
  onRequestUpload?: () => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export const AudioOverviewCard: React.FC<AudioOverviewCardProps> = ({
  selectedSources,
  language,
  overview,
  onSaveOverview,
  onAddSource,
  onRequestUpload,
}) => {
  const [focusPrompt, setFocusPrompt] = useState('');
  const [length, setLength] = useState<'short' | 'default'>('short');
  const [generating, setGenerating] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [error, setError] = useState('');
  const [showTranscript, setShowTranscript] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);

  // Interactive Mode ("Join the conversation")
  const [qaInput, setQaInput] = useState('');
  const [qaBusy, setQaBusy] = useState(false);
  const [qaReplies, setQaReplies] = useState<Array<{ q: string; script: AudioDialogueLine[]; audioUrl?: string }>>([]);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const audioUrl = useMemo(() => {
    if (!overview?.audioBase64) return '';
    try {
      const binary = atob(overview.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: overview.mimeType || 'audio/wav' });
      return URL.createObjectURL(blob);
    } catch {
      return '';
    }
  }, [overview?.audioBase64, overview?.mimeType]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const generateFromSources = async (sourcesToUse: NotebookSource[]) => {
    const res = await apiPost<{
      title: string;
      script: AudioDialogueLine[];
      audioBase64: string;
      mimeType: string;
      audioError?: string;
    }>('/api/notebook/audio-overview', {
      sources: sourcesToUse.map((s) => ({ id: s.id, title: s.title, type: s.type, content: s.content })),
      focusPrompt: focusPrompt.trim(),
      length,
      language,
    });
    onSaveOverview({
      title: res.title,
      script: res.script,
      audioBase64: res.audioBase64 || undefined,
      mimeType: res.mimeType || 'audio/wav',
      audioError: res.audioError || undefined,
      focusPrompt: focusPrompt.trim(),
      length,
      generatedAtMs: Date.now(),
    });
    setShowTranscript(true);
    setPlaying(false);
  };

  const handleGenerate = async () => {
    if (!selectedSources.length) {
      setError('Select a source or upload a file below first.');
      return;
    }
    setError('');
    setGenerating(true);
    setUploadStatus('Recording podcast...');
    try {
      await generateFromSources(selectedSources);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate Audio Overview.');
    } finally {
      setGenerating(false);
      setUploadStatus('');
    }
  };

  const handleUploadAndGenerate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setGenerating(true);
    setUploadStatus('Analyzing file...');
    try {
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
        throw new Error('Supported formats: PDF, TXT, MD, CSV, images, and audio.');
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
      onAddSource?.(newSource);
      setUploadStatus('Recording podcast...');
      await generateFromSources([newSource]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyze uploaded file.');
    } finally {
      setGenerating(false);
      setUploadStatus('');
    }
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (el.paused) {
      void el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const handleDownload = () => {
    if (!audioUrl) return;
    const a = document.createElement('a');
    a.href = audioUrl;
    a.download = `${(overview?.title || 'audio-overview').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.wav`;
    a.click();
  };

  const handleAskHosts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qaInput.trim() || !selectedSources.length) return;
    const q = qaInput.trim();
    setQaInput('');
    setQaBusy(true);
    setError('');
    try {
      const res = await apiPost<{ script: AudioDialogueLine[]; audioBase64: string }>('/api/notebook/audio-qa', {
        question: q,
        sources: selectedSources.map((s) => ({ id: s.id, title: s.title, type: s.type, content: s.content })),
        language,
      });
      let replyUrl: string | undefined;
      if (res.audioBase64) {
        const bin = atob(res.audioBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        replyUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      }
      setQaReplies((prev) => [{ q, script: res.script || [], audioUrl: replyUrl }, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach the podcast hosts.');
    } finally {
      setQaBusy(false);
    }
  };

  const fmt = (sec: number) => {
    if (!Number.isFinite(sec) || sec <= 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="rounded-2xl border border-[#7047EB]/25 dark:border-[#7047EB]/40 bg-gradient-to-br from-[#7047EB]/8 via-white to-[#E83E8C]/8 dark:from-[#7047EB]/22 dark:via-[#131936] dark:to-[#E83E8C]/18 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="sv-squircle-icon w-9 h-9 bg-gradient-to-br from-[#7047EB] to-[#E83E8C] text-white flex items-center justify-center shadow-sm">
            <Headphones className="w-4 h-4" />
          </span>
          <div>
            <h4 className="text-sm font-extrabold text-[#10152B] dark:text-white leading-tight">Audio Overview</h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">2-Host Deep Dive (Alex &amp; Sam)</p>
          </div>
        </div>
        <span className="text-[10px] font-bold uppercase tracking-wide text-[#E83E8C] dark:text-[#F9A8D4]">
          Podcast
        </span>
      </div>

      {/* Controls */}
      <input
        type="text"
        value={focusPrompt}
        onChange={(e) => setFocusPrompt(e.target.value)}
        placeholder="Optional focus (e.g., explain for exams)"
        className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#0B0F21] px-3 py-2 text-xs text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
      />
      <div className="flex items-center gap-2">
        <select
          value={length}
          onChange={(e) => setLength(e.target.value as 'short' | 'default')}
          className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#0B0F21] px-2.5 py-2 text-xs font-semibold text-[#10152B] dark:text-white focus:outline-none cursor-pointer"
        >
          <option value="short">Shorter (~8 turns)</option>
          <option value="default">Default (~12 turns)</option>
        </select>
        <button
          type="button"
          disabled={generating || !selectedSources.length}
          onClick={handleGenerate}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-white sv-gradient-bg hover:opacity-95 disabled:opacity-50 cursor-pointer shadow-sm"
        >
          {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          {generating ? (uploadStatus || 'Recording...') : overview ? 'Regenerate' : 'Generate'}
        </button>
      </div>

      {/* Direct upload option for Audio Overview */}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <label className={`inline-flex items-center gap-1.5 font-bold text-[#7047EB] dark:text-[#C4B5FD] hover:underline ${generating ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}>
          <Upload className="w-3.5 h-3.5" />
          Upload file &amp; record
          <input
            type="file"
            disabled={generating}
            onChange={handleUploadAndGenerate}
            accept=".pdf,.txt,.md,.csv,image/png,image/jpeg,image/webp,audio/mp3,audio/mpeg,audio/wav,audio/webm,audio/ogg,audio/m4a"
            className="hidden"
          />
        </label>
        {onRequestUpload && (
          <button
            type="button"
            disabled={generating}
            onClick={onRequestUpload}
            className="font-semibold text-slate-500 dark:text-slate-400 hover:text-[#7047EB] dark:hover:text-[#C4B5FD] cursor-pointer"
          >
            Paste / URL
          </button>
        )}
      </div>

      {error && (
        <p className="text-[11px] font-medium text-rose-600 dark:text-rose-300">{error}</p>
      )}

      {/* Player */}
      {overview && (
        <div className="pt-2 border-t border-[#E4E7F5] dark:border-[#222B52] space-y-2.5">
          <div className="text-xs font-bold text-[#10152B] dark:text-white truncate">{overview.title}</div>

          {audioUrl ? (
            <>
              <audio
                ref={audioRef}
                src={audioUrl}
                onTimeUpdate={(e) => setProgress(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
                onEnded={() => setPlaying(false)}
                className="hidden"
              />
              <div className="flex items-center gap-2 rounded-xl bg-white dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52] px-3 py-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="w-8 h-8 rounded-full sv-gradient-bg text-white flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label={playing ? 'Pause Audio Overview' : 'Play Audio Overview'}
                >
                  {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                </button>
                <div className="flex-1 min-w-0">
                  <input
                    type="range"
                    min={0}
                    max={duration || 1}
                    step={0.1}
                    value={progress}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setProgress(val);
                      if (audioRef.current) audioRef.current.currentTime = val;
                    }}
                    className="w-full accent-[#7047EB] cursor-pointer h-1.5"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500 tabular-nums mt-0.5">
                    <span>{fmt(progress)}</span>
                    <span>{fmt(duration)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPlaybackRate((r) => (r >= 2 ? 1 : Number((r + 0.25).toFixed(2))))}
                  className="text-[10px] font-bold text-[#7047EB] dark:text-[#C4B5FD] px-1.5 py-1 rounded hover:bg-[#7047EB]/10 cursor-pointer tabular-nums"
                  title="Playback speed"
                >
                  {playbackRate}x
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-[#3978F6] cursor-pointer"
                  title="Download WAV"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 rounded-lg px-2.5 py-1.5">
              {overview.audioError || 'Regenerate to synthesize fresh voice audio for this session.'}
            </p>
          )}

          <button
            type="button"
            onClick={() => setShowTranscript(!showTranscript)}
            className="text-[11px] font-bold text-[#7047EB] dark:text-[#C4B5FD] hover:underline cursor-pointer"
          >
            {showTranscript ? 'Hide Transcript' : `Show Transcript (${overview.script.length} turns)`}
          </button>

          {showTranscript && (
            <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
              {overview.script.map((line, i) => (
                <div key={i} className="text-[11px] leading-relaxed rounded-lg bg-white/80 dark:bg-[#0B0F21]/80 px-2.5 py-1.5">
                  <span className={`font-extrabold ${line.speaker === 'Alex' ? 'text-[#7047EB] dark:text-[#C4B5FD]' : 'text-[#E83E8C] dark:text-[#F9A8D4]'}`}>
                    {line.speaker}:
                  </span>{' '}
                  <span className="text-slate-700 dark:text-slate-200">{line.text}</span>
                </div>
              ))}
            </div>
          )}

          {/* Interactive Mode ("Join the conversation") */}
          <form onSubmit={handleAskHosts} className="pt-2 border-t border-[#E4E7F5] dark:border-[#222B52] space-y-2">
            <div className="flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <MessageCircle className="w-3.5 h-3.5 text-[#19B8A6]" />
              Interactive Mode — Ask the hosts
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={qaInput}
                onChange={(e) => setQaInput(e.target.value)}
                placeholder="Jump in with a question..."
                className="flex-1 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#0B0F21] px-2.5 py-1.5 text-[11px] text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#19B8A6]"
              />
              <button
                type="submit"
                disabled={qaBusy || !qaInput.trim()}
                className="p-1.5 rounded-lg sv-guest-btn text-white disabled:opacity-50 cursor-pointer shrink-0"
                title="Ask hosts"
              >
                {qaBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              </button>
            </div>
            {qaReplies.slice(0, 2).map((rep, ri) => (
              <div key={ri} className="rounded-lg bg-white/80 dark:bg-[#0B0F21]/80 p-2 space-y-1 text-[11px]">
                <div className="font-bold text-[#19B8A6]">You asked: {rep.q}</div>
                {rep.script.map((l, li) => (
                  <p key={li} className="text-slate-700 dark:text-slate-200">
                    <strong>{l.speaker}:</strong> {l.text}
                  </p>
                ))}
                {rep.audioUrl && (
                  <audio controls src={rep.audioUrl} className="w-full h-7 mt-1" />
                )}
              </div>
            ))}
          </form>
        </div>
      )}
    </div>
  );
};
