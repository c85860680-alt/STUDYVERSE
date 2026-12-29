import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Code2,
  Copy,
  Edit3,
  GraduationCap,
  Lightbulb,
  Menu,
  Mic,
  MicOff,
  PenTool,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../../lib/firebase';
import { apiPost } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { StudyverseSpinner } from '../../components/Brand';
import type {
  ChatbotMessageItem,
  ChatbotMode,
  ChatbotSessionItem,
  LanguageCode,
} from '../../types/studyverse';

const STORAGE_KEY_PREFIX = 'sv_chatbot_sessions_v1_';

const MODES: {
  id: ChatbotMode;
  label: string;
  desc: string;
  gradient: string;
  icon: React.ComponentType<{ className?: string }>;
  prompts: string[];
}[] = [
  {
    id: 'general',
    label: 'General Assistant',
    desc: 'Ask anything, translate, brainstorm, or explore ideas.',
    gradient: 'from-[#7047EB] to-[#3978F6]',
    icon: Bot,
    prompts: [
      'Explain quantum entanglement in 3 simple bullet points',
      'Translate "Hard work beats talent when talent does not work hard" into Hindi and Kannada',
      'Mujhe ek simple daily routine plan batao exams ke liye',
    ],
  },
  {
    id: 'study',
    label: 'Study Assistant',
    desc: 'Clear step-by-step explanations and exam revision help.',
    gradient: 'from-[#19B8A6] to-[#3978F6]',
    icon: GraduationCap,
    prompts: [
      'Teach me Photosynthesis with a memory trick',
      'Compare mitosis and meiosis in a concise table',
      'Give me 5 rapid-fire practice questions on Newton’s Laws',
    ],
  },
  {
    id: 'creative',
    label: 'Creative Assistant',
    desc: 'Brainstorm stories, video ideas, scripts, and concepts.',
    gradient: 'from-[#E83E8C] to-[#FF914D]',
    icon: Lightbulb,
    prompts: [
      'Brainstorm 5 YouTube science-short video ideas for students',
      'Write a short sci-fi opening scene set on a floating library',
      'Suggest catchy team names for a robotics hackathon',
    ],
  },
  {
    id: 'coding',
    label: 'Coding Assistant',
    desc: 'Debug errors, explain logic, and write clean code.',
    gradient: 'from-[#3978F6] to-[#7047EB]',
    icon: Code2,
    prompts: [
      'Explain recursion in Python with a visual trace',
      'Write a responsive CSS grid layout for dashboard cards',
      'How do async/await and Promises differ in JavaScript?',
    ],
  },
  {
    id: 'writing',
    label: 'Writing Assistant',
    desc: 'Draft essays, emails, summaries, and polish grammar.',
    gradient: 'from-[#FF914D] to-[#E83E8C]',
    icon: PenTool,
    prompts: [
      'Draft a polite email asking my teacher for an assignment extension',
      'Polish this paragraph to sound clearer and more confident',
      'Write a 2-minute speech on "Artificial Intelligence in Education"',
    ],
  },
];

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function readLocalSessions(uid: string): ChatbotSessionItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFIX + uid);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalSessions(uid: string, sessions: ChatbotSessionItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + uid, JSON.stringify(sessions.slice(0, 40)));
  } catch {
    // Ignore storage quota issues
  }
}

export const AIChatbotPage: React.FC = () => {
  const { profile, firebaseUser, language, setLanguage } = useApp();
  const uid = firebaseUser?.uid || profile?.uid || 'guest_local';
  const canSyncCloud = Boolean(firebaseUser && !profile?.isGuest && isFirebaseConfigured);

  const [sessions, setSessions] = useState<ChatbotSessionItem[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [mode, setMode] = useState<ChatbotMode>('general');
  const [chatLang, setChatLang] = useState<LanguageCode>(language || 'auto');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [renamingId, setRenamingId] = useState('');
  const [renameDraft, setRenameDraft] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Voice input state
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Load sessions from Firestore (if signed in) or localStorage
  useEffect(() => {
    let active = true;
    const local = readLocalSessions(uid);
    if (local.length) {
      setSessions(local);
      setActiveId(local[0].id);
      setMode(local[0].mode);
    }

    if (!canSyncCloud || !firebaseUser) return;
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'users', firebaseUser.uid, 'chatbotSessions'));
        if (!active) return;
        const cloud: ChatbotSessionItem[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          if (typeof data.payloadJson === 'string') {
            try {
              const parsed = JSON.parse(data.payloadJson) as ChatbotSessionItem;
              cloud.push(parsed);
            } catch {
              // skip corrupt item
            }
          }
        });
        if (cloud.length) {
          cloud.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
          setSessions(cloud);
          writeLocalSessions(uid, cloud);
          setActiveId((prev) => prev || cloud[0].id);
        }
      } catch {
        // Offline or permission fallback to local cache
      }
    })();
    return () => {
      active = false;
    };
  }, [canSyncCloud, firebaseUser, uid]);

  const persistSession = useCallback(
    async (session: ChatbotSessionItem) => {
      if (!canSyncCloud || !firebaseUser) return;
      try {
        const serialized = JSON.stringify(session);
        if (serialized.length > 850_000) return;
        await setDoc(doc(db, 'users', firebaseUser.uid, 'chatbotSessions', session.id), {
          ownerId: firebaseUser.uid,
          title: session.title.slice(0, 140),
          mode: session.mode,
          payloadJson: serialized,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Keep local copy even if cloud write fails
      }
    },
    [canSyncCloud, firebaseUser]
  );

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeId) || null,
    [sessions, activeId]
  );

  const activeModeObj = useMemo(
    () => MODES.find((m) => m.id === (activeSession?.mode || mode)) || MODES[0],
    [activeSession?.mode, mode]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages.length, loading]);

  const handleNewChat = (targetMode: ChatbotMode = mode) => {
    const id = makeId('chat');
    const created: ChatbotSessionItem = {
      id,
      ownerId: uid,
      title: 'New Conversation',
      mode: targetMode,
      messages: [],
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
    const next = [created, ...sessions];
    setSessions(next);
    setActiveId(id);
    setMode(targetMode);
    setError('');
    setSidebarOpen(false);
    writeLocalSessions(uid, next);
  };

  const handleSwitchMode = (nextMode: ChatbotMode) => {
    setMode(nextMode);
    if (!activeSession) return;
    const updated: ChatbotSessionItem = { ...activeSession, mode: nextMode, updatedAtMs: Date.now() };
    const next = sessions.map((s) => (s.id === activeSession.id ? updated : s));
    setSessions(next);
    writeLocalSessions(uid, next);
    void persistSession(updated);
  };

  const handleRenameSubmit = (sessionId: string) => {
    const trimmed = renameDraft.trim().slice(0, 80);
    setRenamingId('');
    if (!trimmed) return;
    const next = sessions.map((s) =>
      s.id === sessionId ? { ...s, title: trimmed, updatedAtMs: Date.now() } : s
    );
    setSessions(next);
    writeLocalSessions(uid, next);
    const updated = next.find((s) => s.id === sessionId);
    if (updated) void persistSession(updated);
  };

  const handleDeleteSession = async (sessionId: string) => {
    const next = sessions.filter((s) => s.id !== sessionId);
    setSessions(next);
    writeLocalSessions(uid, next);
    if (activeId === sessionId) {
      setActiveId(next[0]?.id || '');
    }
    if (canSyncCloud && firebaseUser) {
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'chatbotSessions', sessionId));
      } catch {
        // Ignore delete sync error
      }
    }
  };

  const toggleVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice input is not supported in this browser.');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = chatLang === 'hi' ? 'hi-IN' : chatLang === 'kn' ? 'kn-IN' : 'en-IN';
      rec.interimResults = false;
      rec.onresult = (evt: any) => {
        const transcript = evt.results?.[0]?.[0]?.transcript || '';
        if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const sendMessage = async (promptOverride?: string) => {
    const textToSend = (promptOverride ?? input).trim();
    if (!textToSend || loading) return;

    setError('');
    setInput('');

    let targetSession = activeSession;
    let nextSessions = [...sessions];

    if (!targetSession) {
      const id = makeId('chat');
      targetSession = {
        id,
        ownerId: uid,
        title: textToSend.slice(0, 46),
        mode,
        messages: [],
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
      nextSessions = [targetSession, ...nextSessions];
      setActiveId(id);
    }

    const userMsg: ChatbotMessageItem = {
      id: makeId('msg'),
      role: 'user',
      text: textToSend,
      createdAtMs: Date.now(),
    };

    const autoTitle =
      targetSession.messages.length === 0 && targetSession.title === 'New Conversation'
        ? textToSend.slice(0, 46)
        : targetSession.title;

    const updatedWithUser: ChatbotSessionItem = {
      ...targetSession,
      title: autoTitle,
      mode: targetSession.mode || mode,
      messages: [...targetSession.messages, userMsg],
      updatedAtMs: Date.now(),
    };

    nextSessions = nextSessions.map((s) => (s.id === updatedWithUser.id ? updatedWithUser : s));
    setSessions(nextSessions);
    writeLocalSessions(uid, nextSessions);
    setLoading(true);

    try {
      const data = await apiPost<{ reply: string; mode: ChatbotMode }>('/api/chatbot', {
        message: userMsg.text,
        mode: updatedWithUser.mode,
        language: chatLang,
        history: targetSession.messages.slice(-12).map((m) => ({ role: m.role, text: m.text })),
      });

      const assistantMsg: ChatbotMessageItem = {
        id: makeId('msg'),
        role: 'assistant',
        text: data.reply,
        createdAtMs: Date.now(),
      };

      const finalSession: ChatbotSessionItem = {
        ...updatedWithUser,
        messages: [...updatedWithUser.messages, assistantMsg],
        updatedAtMs: Date.now(),
      };
      const finalList = nextSessions.map((s) => (s.id === finalSession.id ? finalSession : s));
      setSessions(finalList);
      writeLocalSessions(uid, finalList);
      void persistSession(finalSession);
      window.dispatchEvent(new Event('sv:credits-updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not get a reply from AI Chatbot.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? '' : prev)), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="p-3.5 border-b border-[#E4E7F5] dark:border-[#222B52]">
        <button
          type="button"
          onClick={() => handleNewChat(mode)}
          className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#7047EB] via-[#E83E8C] to-[#FF914D] px-4 py-2.5 text-sm font-bold text-white shadow-md hover:brightness-110 transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {sessions.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-400 dark:text-slate-500">
            No conversations yet. Start a new chat or pick a prompt!
          </p>
        ) : (
          sessions.map((s) => {
            const selected = s.id === activeId;
            return (
              <div
                key={s.id}
                className={`group rounded-2xl px-3 py-2.5 transition flex items-center gap-2 ${
                  selected
                    ? 'bg-[#7047EB]/12 dark:bg-[#7047EB]/25 text-[#7047EB] dark:text-[#C4B5FD]'
                    : 'hover:bg-[#F5F6FC] dark:hover:bg-[#172042] text-[#10152B] dark:text-slate-200'
                }`}
              >
                {renamingId === s.id ? (
                  <input
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={() => handleRenameSubmit(s.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRenameSubmit(s.id);
                      if (e.key === 'Escape') setRenamingId('');
                    }}
                    className="flex-1 min-w-0 rounded-lg border border-[#7047EB] bg-white dark:bg-[#0B0F21] px-2 py-1 text-xs focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveId(s.id);
                      setMode(s.mode);
                      setSidebarOpen(false);
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-bold truncate">{s.title}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 capitalize">
                      {s.mode} · {s.messages.length} msg{s.messages.length === 1 ? '' : 's'}
                    </div>
                  </button>
                )}

                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition shrink-0">
                  <button
                    type="button"
                    title="Rename chat"
                    onClick={() => {
                      setRenamingId(s.id);
                      setRenameDraft(s.title);
                    }}
                    className="p-1 rounded-lg hover:bg-white/70 dark:hover:bg-[#0B0F21] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete chat"
                    onClick={() => void handleDeleteSession(s.id)}
                    className="p-1 rounded-lg hover:bg-rose-500/15 text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="h-[calc(100vh-112px)] min-h-[560px] flex rounded-3xl overflow-hidden border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] shadow-sm relative">
      {/* Desktop Conversation Sidebar */}
      <aside className="hidden md:block w-72 shrink-0 border-r border-[#E4E7F5] dark:border-[#222B52] bg-[#FAFBFD] dark:bg-[#0F142C]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSidebarOpen(false)} />
          <div className="relative z-10 w-72 max-w-[82vw] bg-white dark:bg-[#0F142C] h-full shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E4E7F5] dark:border-[#222B52]">
              <span className="text-sm font-extrabold text-[#10152B] dark:text-white">Conversations</span>
              <button type="button" onClick={() => setSidebarOpen(false)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Chat Pane */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar with 5 Modes + Language */}
        <header className="px-4 py-3 border-b border-[#E4E7F5] dark:border-[#222B52] flex flex-wrap items-center justify-between gap-2.5 bg-white/90 dark:bg-[#131936]/90 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden p-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] cursor-pointer"
              title="Open conversations"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className={`w-9 h-9 rounded-2xl bg-gradient-to-br ${activeModeObj.gradient} flex items-center justify-center text-white shadow-sm shrink-0`}>
              <activeModeObj.icon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h1 className="text-sm font-extrabold text-[#10152B] dark:text-white truncate">
                AI Chatbot
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {activeModeObj.label} · Standalone Assistant
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={chatLang}
              onChange={(e) => {
                const next = e.target.value as LanguageCode;
                setChatLang(next);
                setLanguage(next);
              }}
              aria-label="Chatbot language"
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-1.5 text-xs font-semibold text-[#10152B] dark:text-white focus:outline-none focus:border-[#7047EB]"
            >
              <option value="auto">Auto Language</option>
              <option value="en">English</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="hinglish">Roman Hindi (Hinglish)</option>
              <option value="kn">Kannada (ಕನ್ನಡ)</option>
            </select>
          </div>
        </header>

        {/* Mode Selector Strip */}
        <div className="px-4 py-2 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center gap-2 overflow-x-auto bg-[#F5F6FC]/50 dark:bg-[#0B0F21]/40">
          {MODES.map((m) => {
            const active = (activeSession?.mode || mode) === m.id;
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleSwitchMode(m.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  active
                    ? `bg-gradient-to-r ${m.gradient} text-white shadow-sm`
                    : 'bg-white dark:bg-[#131936] text-slate-600 dark:text-slate-300 border border-[#E4E7F5] dark:border-[#222B52] hover:border-[#7047EB]/50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {m.label.replace(' Assistant', '')}
              </button>
            );
          })}
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
          {!activeSession || activeSession.messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-2xl mx-auto py-8">
              <div className={`w-16 h-16 rounded-3xl bg-gradient-to-br ${activeModeObj.gradient} text-white flex items-center justify-center shadow-xl shadow-[#7047EB]/25 mb-4`}>
                <Sparkles className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-extrabold text-[#10152B] dark:text-white tracking-tight">
                How can I help you today?
              </h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                {activeModeObj.desc} Supports English, Hindi, Kannada, and Roman Hindi (Hinglish).
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 w-full">
                {activeModeObj.prompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3.5 text-left text-xs font-semibold text-[#10152B] dark:text-slate-200 hover:border-[#7047EB] hover:bg-white dark:hover:bg-[#172042] transition cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            activeSession.messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] sm:max-w-[75%] rounded-3xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words shadow-sm ${
                      isUser
                        ? 'bg-gradient-to-br from-[#7047EB] to-[#3978F6] text-white rounded-br-md'
                        : 'bg-[#F5F6FC] dark:bg-[#0B0F21] text-[#10152B] dark:text-slate-100 border border-[#E4E7F5] dark:border-[#222B52] rounded-bl-md'
                    }`}
                  >
                    <div>{msg.text}</div>
                    {!isUser && (
                      <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.text)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-[#7047EB] dark:hover:text-[#C4B5FD] cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="rounded-3xl rounded-bl-md px-5 py-3 bg-[#F5F6FC] dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52] flex items-center gap-3">
                <StudyverseSpinner size="sm" />
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Thinking...
                </span>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Composer */}
        <div className="p-3.5 sm:p-4 border-t border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936]">
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={toggleVoice}
              title={listening ? 'Stop voice input' : 'Start voice input'}
              className={`shrink-0 w-10 h-10 rounded-2xl border flex items-center justify-center cursor-pointer transition ${
                listening
                  ? 'border-rose-500 bg-rose-500 text-white'
                  : 'border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] text-slate-600 dark:text-slate-300 hover:border-[#7047EB]'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Ask anything in English, Hindi, Kannada, or Hinglish..."
              className="flex-1 resize-none rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm text-[#10152B] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#7047EB] max-h-32"
            />

            <button
              type="button"
              disabled={loading || !input.trim()}
              onClick={() => void sendMessage()}
              className="shrink-0 w-10 h-10 rounded-2xl bg-gradient-to-br from-[#7047EB] via-[#E83E8C] to-[#FF914D] text-white flex items-center justify-center shadow-md hover:brightness-110 disabled:opacity-45 cursor-pointer"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
