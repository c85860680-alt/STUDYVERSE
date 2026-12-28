import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  FileText,
  Globe,
  History,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SUBJECTS } from '../../data/catalog';
import { apiPost } from '../../lib/api';
import {
  CHAT_EXAMPLE_PROMPTS,
  detectLanguage,
  getLanguageOption,
  getSpeechLocale,
  LANGUAGE_OPTIONS,
} from '../../lib/multilingual';
import { MarkdownView } from '../../components/MarkdownView';
import { StudyverseSpinner } from '../../components/Brand';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import { useNotebookBridge } from '../../context/NotebookBridgeContext';
import type { LanguageCode } from '../../types/studyverse';

export type TutorMode = 'tutor' | 'voice' | 'doubt' | 'homework';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  detectedLanguage?: string;
  followUpQuestions?: string[];
  citedSource?: string;
  createdAtMs: number;
}

interface AttachedSource {
  title: string;
  content: string;
}

interface SavedThread {
  id: string;
  mode: TutorMode;
  title: string;
  subject: string;
  source?: AttachedSource | null;
  messages: ChatMsg[];
  updatedAtMs: number;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const HISTORY_KEY = 'sv_tutor_threads_v1';

const MODE_META: Record<
  TutorMode,
  { title: string; subtitle: string; emptyHeading: string; emptyDesc: string; placeholder: string }
> = {
  tutor: {
    title: 'AI Tutor',
    subtitle: 'Multilingual step-by-step tutor · understands English, Hindi, Hinglish, Kannada & more',
    emptyHeading: 'Ask anything in any language',
    emptyDesc: 'Type naturally in English, Hinglish ("Photosynthesis ka matlab?"), Roman Kannada ("andre enu?"), Hindi, or attach a PDF/image for source-grounded answers.',
    placeholder: 'Ask a question (e.g., "Photosynthesis ka matlab kya hai?")...',
  },
  voice: {
    title: 'Voice Tutor',
    subtitle: 'Tap the mic and ask aloud · replies are spoken back automatically',
    emptyHeading: 'Tap the microphone and speak',
    emptyDesc: 'Ask in English, Hindi, Hinglish, Kannada, or any supported language. Your tutor transcribes your voice and speaks the explanation back.',
    placeholder: 'Tap the mic to speak, or type your question here...',
  },
  doubt: {
    title: 'AI Doubt Solver',
    subtitle: 'Quickly clear tricky textbook doubts, formulas, or PDF paragraphs',
    emptyHeading: 'Stuck on a tough concept or doubt?',
    emptyDesc: 'Paste the confusing line, upload a photo/PDF of the page, or ask in your own words to get a crystal-clear breakdown.',
    placeholder: 'Describe your doubt or ask about your uploaded file...',
  },
  homework: {
    title: 'Homework Helper',
    subtitle: 'Guided step-by-step homework hints & verified solutions',
    emptyHeading: 'Get guided help with homework',
    emptyDesc: 'Upload a worksheet PDF/photo or type your homework question. Learn every step instead of just copying an answer.',
    placeholder: 'Type your homework question or upload a photo/PDF...',
  },
};

function readThreads(): SavedThread[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedThread[]) : [];
  } catch {
    return [];
  }
}

function writeThreads(threads: SavedThread[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(threads.slice(0, 30)));
  } catch {
    // ignore storage quota
  }
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

async function extractFileSource(file: File, language: LanguageCode): Promise<AttachedSource> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv')) {
    return { title: file.name, content: (await file.text()).slice(0, 24000) };
  }
  const base64Data = await readFileAsBase64(file);
  const kind =
    file.type === 'application/pdf' || lower.endsWith('.pdf')
      ? 'pdf'
      : file.type.startsWith('image/')
      ? 'image'
      : file.type.startsWith('audio/')
      ? 'audio'
      : '';
  if (!kind) {
    throw new Error('Supported files: PDF, TXT, MD, CSV, PNG/JPG/WEBP images, and audio.');
  }
  const res = await apiPost<{ title: string; content: string }>('/api/notebook/extract-source', {
    kind,
    title: file.name,
    base64Data,
    mimeType: file.type || (kind === 'pdf' ? 'application/pdf' : 'application/octet-stream'),
    language,
  });
  return { title: res.title || file.name, content: (res.content || '').slice(0, 24000) };
}

export const AITutorPage: React.FC<{ voiceMode?: boolean; mode?: TutorMode }> = ({
  voiceMode = false,
  mode,
}) => {
  const activeMode: TutorMode = mode ?? (voiceMode ? 'voice' : 'tutor');
  const meta = MODE_META[activeMode];
  const { profile, language, setLanguage, saveNote, recordStudyActivity } = useApp();
  const { registerLatestDraft } = useNotebookBridge();

  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [input, setInput] = useState('');
  const [threads, setThreads] = useState<SavedThread[]>(() => readThreads());
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [attachedSource, setAttachedSource] = useState<AttachedSource | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(activeMode === 'voice');
  const [savedNotice, setSavedNotice] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recogRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    setAutoSpeak(activeMode === 'voice');
  }, [activeMode]);

  useEffect(() => {
    // Load the most recent thread for this mode if none is active
    const latest = threads.find((t) => t.mode === activeMode);
    if (latest) {
      setActiveThreadId(latest.id);
      setMessages(latest.messages);
      setSubject(latest.subject || SUBJECTS[0]);
      setAttachedSource(latest.source || null);
    } else {
      setActiveThreadId(null);
      setMessages([]);
      setAttachedSource(null);
    }
    setError('');
    setShowHistory(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMode]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
    const lastAi = [...messages].reverse().find((m) => m.role === 'assistant');
    if (lastAi) {
      registerLatestDraft({
        title: `${meta.title} · ${subject}`,
        content: lastAi.content,
        saveAs: 'both',
        sourceType: 'note',
        artifactKind: 'note',
        featureLabel: meta.title,
      });
    }
  }, [messages, loading, meta.title, subject, registerLatestDraft]);

  const liveDetected = useMemo(
    () => (input.trim().length >= 3 ? detectLanguage(input) : null),
    [input]
  );

  const persistThread = (
    nextMsgs: ChatMsg[],
    source: AttachedSource | null,
    existingId: string | null,
    subj: string
  ): string => {
    const id = existingId || `th_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const firstUser = nextMsgs.find((m) => m.role === 'user')?.content || 'New Conversation';
    const title = firstUser.slice(0, 56);
    const updated: SavedThread = {
      id,
      mode: activeMode,
      title,
      subject: subj,
      source,
      messages: nextMsgs.slice(-40),
      updatedAtMs: Date.now(),
    };
    setThreads((prev) => {
      const next = [updated, ...prev.filter((t) => t.id !== id)].slice(0, 30);
      writeThreads(next);
      return next;
    });
    return id;
  };

  const speakText = (text: string, langCode?: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const clean = text.replace(/[*#`_]/g, '').replace(/\[\d+\]/g, '').slice(0, 1400);
    const utter = new SpeechSynthesisUtterance(clean);
    const resolved =
      langCode && langCode !== 'auto'
        ? langCode
        : language === 'auto'
        ? detectLanguage(clean).code
        : language;
    utter.lang = getSpeechLocale(resolved);
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  const stopSpeaking = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  const toggleListen = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setError('Speech recognition is not supported in this browser. Try Chrome or Edge, or type your question below.');
      return;
    }
    if (listening && recogRef.current) {
      recogRef.current.stop();
      setListening(false);
      return;
    }
    setError('');
    const recog = new SR();
    recog.lang = getSpeechLocale(language === 'auto' ? liveDetected?.code || 'en' : language);
    recog.interimResults = false;
    recog.continuous = false;
    recog.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput(transcript);
        if (activeMode === 'voice') {
          void sendMessage(transcript);
        }
      }
    };
    recog.onerror = () => {
      setListening(false);
      setError('Could not capture audio. Please check microphone permissions.');
    };
    recog.onend = () => setListening(false);
    recogRef.current = recog;
    recog.start();
    setListening(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const src = await extractFileSource(file, language);
      setAttachedSource(src);
      setSavedNotice(`Attached "${src.title}" — answers will stay grounded in this file.`);
      setTimeout(() => setSavedNotice(''), 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process uploaded file.');
    } finally {
      setUploading(false);
    }
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || loading) return;
    setError('');
    setInput('');
    const userMsg: ChatMsg = { role: 'user', content: text, createdAtMs: Date.now() };
    const nextHistory: ChatMsg[] = [...messages, userMsg];
    setMessages(nextHistory);
    setLoading(true);
    const threadId = persistThread(nextHistory, attachedSource, activeThreadId, subject);
    if (!activeThreadId) setActiveThreadId(threadId);

    try {
      const data = await apiPost<{
        reply: string;
        followUpQuestions?: string[];
        detectedLanguage?: string;
        citedSource?: string;
      }>('/api/ai/tutor', {
        message: text,
        history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        gradeLevel: profile?.gradeLevel || 10,
        subject,
        language,
        mode: activeMode,
        sourceTitle: attachedSource?.title || '',
        sourceContent: attachedSource?.content || '',
      });
      const aiMsg: ChatMsg = {
        role: 'assistant',
        content: data.reply,
        followUpQuestions: Array.isArray(data.followUpQuestions) ? data.followUpQuestions : [],
        detectedLanguage: data.detectedLanguage || '',
        citedSource: data.citedSource || (attachedSource?.title ? attachedSource.title : ''),
        createdAtMs: Date.now(),
      };
      const updatedMsgs = [...nextHistory, aiMsg];
      setMessages(updatedMsgs);
      persistThread(updatedMsgs, attachedSource, threadId, subject);
      void recordStudyActivity(3, 0);
      if (autoSpeak) speakText(data.reply, data.detectedLanguage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Tutor.');
    } finally {
      setLoading(false);
    }
  };

  const startNewChat = () => {
    stopSpeaking();
    setActiveThreadId(null);
    setMessages([]);
    setError('');
    setShowHistory(false);
  };

  const clearConversation = () => {
    stopSpeaking();
    if (activeThreadId) {
      setThreads((prev) => {
        const next = prev.filter((t) => t.id !== activeThreadId);
        writeThreads(next);
        return next;
      });
    }
    setActiveThreadId(null);
    setMessages([]);
    setError('');
  };

  const openThread = (th: SavedThread) => {
    stopSpeaking();
    setActiveThreadId(th.id);
    setMessages(th.messages);
    setSubject(th.subject || SUBJECTS[0]);
    setAttachedSource(th.source || null);
    setShowHistory(false);
  };

  const deleteThread = (id: string) => {
    setThreads((prev) => {
      const next = prev.filter((t) => t.id !== id);
      writeThreads(next);
      return next;
    });
    if (activeThreadId === id) {
      setActiveThreadId(null);
      setMessages([]);
    }
  };

  const handleSaveNote = async (content: string) => {
    await saveNote({
      title: `${meta.title} · ${subject}`,
      subject,
      source: 'tutor',
      content,
    });
    setSavedNotice('Saved to your offline notes.');
    setTimeout(() => setSavedNotice(''), 2500);
  };

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      // clipboard blocked
    }
  };

  const modeThreads = threads.filter((t) => t.mode === activeMode);

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white flex items-center gap-2">
            <span>{meta.title}</span>
            {language === 'auto' && (
              <span className="text-[11px] font-bold text-[#19B8A6] bg-[#19B8A6]/12 px-2 py-0.5 rounded-lg">
                Auto-Detect
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Class {profile?.gradeLevel || 10} · {meta.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-2 text-xs font-semibold text-[#10152B] dark:text-white cursor-pointer"
            aria-label="Subject"
          >
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <div className="relative flex items-center">
            <Globe className="w-3.5 h-3.5 text-[#7047EB] absolute left-2.5 pointer-events-none" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] pl-7 pr-2.5 py-2 text-xs font-semibold text-[#10152B] dark:text-white cursor-pointer"
              aria-label="Response language"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              if (speaking) stopSpeaking();
              setAutoSpeak((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold border transition cursor-pointer ${
              autoSpeak
                ? 'bg-[#7047EB] text-white border-[#7047EB]'
                : 'border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300'
            }`}
            title="Auto read aloud"
          >
            {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{autoSpeak ? 'Voice On' : 'Voice Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold border transition cursor-pointer ${
              showHistory
                ? 'border-[#7047EB] text-[#7047EB] dark:text-[#C4B5FD] bg-[#7047EB]/10'
                : 'border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300'
            }`}
            title="Chat history"
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">History</span>
            {modeThreads.length > 0 && (
              <span className="tabular-nums text-[10px] font-bold opacity-80">({modeThreads.length})</span>
            )}
          </button>

          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold border border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300 hover:border-[#7047EB] cursor-pointer"
            title="New chat"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden md:inline">New</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearConversation}
              className="p-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] text-slate-500 hover:text-rose-600 cursor-pointer"
              title="Clear conversation"
              aria-label="Clear conversation"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Saved Chat History Panel */}
      {showHistory && (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Saved Conversations ({modeThreads.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className="text-slate-400 hover:text-[#10152B] dark:hover:text-white cursor-pointer"
              aria-label="Close history"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {modeThreads.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
              No saved chats yet. Start asking questions and your conversations will be saved automatically.
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
              {modeThreads.map((th) => (
                <div
                  key={th.id}
                  className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                    th.id === activeThreadId
                      ? 'border-[#7047EB] bg-[#7047EB]/8 dark:bg-[#7047EB]/20'
                      : 'border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openThread(th)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-bold text-[#10152B] dark:text-white truncate">{th.title}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {th.subject} · {th.messages.length} msgs
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteThread(th.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                    aria-label="Delete conversation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Attached Source Grounding Chip */}
      {attachedSource && (
        <div className="rounded-xl bg-[#7047EB]/10 dark:bg-[#7047EB]/20 border border-[#7047EB]/30 px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-[#7047EB] dark:text-[#C4B5FD] shrink-0" />
            <span className="text-xs font-bold text-[#10152B] dark:text-white truncate">
              Source attached: {attachedSource.title}
            </span>
            <span className="hidden sm:inline text-[11px] text-[#7047EB] dark:text-[#C4B5FD] font-semibold">
              (Answers grounded in this file across any language)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAttachedSource(null)}
            className="p-1 rounded-lg text-slate-500 hover:text-rose-600 cursor-pointer shrink-0"
            aria-label="Remove attached file"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {savedNotice && (
        <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 px-1">{savedNotice}</div>
      )}

      {/* Chat Thread */}
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] min-h-[400px] max-h-[58vh] overflow-y-auto p-4 sm:p-5 space-y-4">
        {messages.length === 0 ? (
          <div className="py-8 text-center max-w-2xl mx-auto">
            <div className="mx-auto w-14 h-14 rounded-2xl sv-gradient-bg text-white flex items-center justify-center shadow-md">
              {activeMode === 'voice' ? <Mic className="w-6 h-6" /> : <Sparkles className="w-6 h-6" />}
            </div>
            <h3 className="mt-4 text-lg font-extrabold text-[#10152B] dark:text-white">
              {meta.emptyHeading}
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
              {meta.emptyDesc}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {CHAT_EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2 text-xs font-semibold text-[#10152B] dark:text-slate-100 hover:border-[#7047EB] hover:text-[#7047EB] dark:hover:text-[#C4B5FD] transition cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 ${
                  msg.role === 'user'
                    ? 'sv-gradient-bg text-white text-sm shadow-sm'
                    : 'bg-[#F5F6FC] dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52]'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap leading-relaxed font-medium">{msg.content}</p>
                ) : (
                  <div className="space-y-2.5">
                    {(msg.detectedLanguage || msg.citedSource) && (
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
                        {msg.detectedLanguage && (
                          <span className="text-[#19B8A6]">
                            Language: {getLanguageOption(msg.detectedLanguage).label}
                          </span>
                        )}
                        {msg.citedSource && (
                          <span className="text-[#7047EB] dark:text-[#C4B5FD]">
                            Grounded in: {msg.citedSource}
                          </span>
                        )}
                      </div>
                    )}
                    <MarkdownView content={msg.content} />
                    <div className="pt-2 border-t border-[#E4E7F5] dark:border-[#222B52] flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg.content, i)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#10152B] dark:hover:text-white cursor-pointer"
                      >
                        {copiedIdx === i ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedIdx === i ? 'Copied' : 'Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => speakText(msg.content, msg.detectedLanguage)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#7047EB] dark:text-[#C4B5FD] hover:underline cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" /> Listen
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveNote(msg.content)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#19B8A6] hover:underline cursor-pointer"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" /> Save Offline
                      </button>
                      <SaveToNotebookButton
                        compact
                        label="Save this in my Notebook"
                        draft={{
                          title: `${meta.title} · ${subject}`,
                          content: msg.content,
                          saveAs: 'both',
                          sourceType: 'note',
                          artifactKind: 'note',
                          featureLabel: meta.title,
                        }}
                      />
                    </div>
                    {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {msg.followUpQuestions.map((fq) => (
                          <button
                            key={fq}
                            type="button"
                            onClick={() => void sendMessage(fq)}
                            className="text-left text-[11px] font-semibold rounded-lg border border-[#7047EB]/25 bg-white dark:bg-[#131936] px-2.5 py-1.5 text-[#10152B] dark:text-slate-200 hover:border-[#7047EB] transition cursor-pointer"
                          >
                            {fq}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {loading && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-[#F5F6FC] dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52] px-4 py-3">
              <StudyverseSpinner size="sm" label="Thinking in your language..." />
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-2.5 space-y-2"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.txt,.md,.csv,image/*,audio/*"
          className="hidden"
          onChange={(e) => void handleFileUpload(e)}
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="p-2.5 rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/12 transition cursor-pointer shrink-0 disabled:opacity-50"
            title="Upload PDF, image, note, or audio source"
            aria-label="Upload file"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={toggleListen}
            className={`p-2.5 rounded-xl transition cursor-pointer shrink-0 ${
              listening
                ? 'bg-rose-600 text-white'
                : 'bg-[#F5F6FC] dark:bg-[#0B0F21] text-[#10152B] dark:text-white hover:bg-[#7047EB]/12'
            }`}
            title={listening ? 'Stop listening' : 'Speak question'}
            aria-label={listening ? 'Stop listening' : 'Speak question'}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={listening ? 'Listening...' : meta.placeholder}
            className="flex-1 bg-transparent px-2 py-2 text-sm text-[#10152B] dark:text-white focus:outline-none min-w-0"
          />

          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold text-white sv-gradient-bg disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>

        {/* Live Detection Hint */}
        {liveDetected && language === 'auto' && (
          <div className="px-2 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Sparkles className="w-3 h-3 text-[#19B8A6]" />
            Detected: <strong className="text-[#19B8A6]">{liveDetected.label}</strong>
            {liveDetected.isRomanized ? ' (Romanized input understood)' : ''}
          </div>
        )}
      </form>
    </div>
  );
};
