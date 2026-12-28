import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  Check,
  CheckSquare,
  Clock,
  Copy,
  FileQuestion,
  FileText,
  GitBranch,
  Globe,
  Headphones,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Link2,
  MessageSquare,
  Mic,
  MicOff,
  NotebookPen,
  Paperclip,
  Plus,
  Search,
  Send,
  Settings2,
  Sparkles,
  Square,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useNotebookBridge } from '../context/NotebookBridgeContext';
import { FEATURES, SIDEBAR_STUDY_FEATURES } from '../data/catalog';
import { FeatureIcon } from '../components/FeatureIcon';
import { FEATURE_SQUIRCLE_GRADIENTS } from '../components/FeatureSquircleDock';
import { CursorClickLoader } from '../components/Brand';
import { apiPost } from '../lib/api';
import {
  CHAT_EXAMPLE_PROMPTS,
  detectLanguage,
  getSpeechLocale,
} from '../lib/multilingual';
import { makeNotebookId } from '../lib/notebookStore';
import { MarkdownView } from '../components/MarkdownView';
import { AddSourceModal } from '../components/notebook/AddSourceModal';
import { AudioOverviewCard } from '../components/notebook/AudioOverviewCard';
import { StudioGenerateModal } from '../components/notebook/StudioGenerateModal';
import {
  MindMapView,
  StudioDataTableView,
  StudioFlashcardsView,
  StudioQuizView,
} from '../components/notebook/StudioArtifactViews';
import type {
  AudioOverviewData,
  ChatCitation,
  ChatStyle,
  Notebook,
  NotebookArtifact,
  NotebookChatMessage,
  NotebookGuideData,
  NotebookSource,
  SourceType,
  StudioArtifactKind,
} from '../types/notebook';

const STUDIO_TOOLS: Array<{
  kind: Exclude<StudioArtifactKind, 'note'>;
  label: string;
  desc: string;
  grad: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { kind: 'study_guide', label: 'Study Guide', desc: 'Terms, quiz & prompts', grad: 'from-[#7047EB] to-[#3978F6]', icon: BookOpen },
  { kind: 'briefing_doc', label: 'Briefing Doc', desc: 'Executive summary', grad: 'from-[#3978F6] to-[#19B8A6]', icon: FileText },
  { kind: 'faq', label: 'FAQ', desc: 'Key Q&A pairs', grad: 'from-[#E83E8C] to-[#FF914D]', icon: HelpCircle },
  { kind: 'timeline', label: 'Timeline', desc: 'Chronological view', grad: 'from-[#FF914D] to-[#F59E0B]', icon: Clock },
  { kind: 'mind_map', label: 'Mind Map', desc: 'Interactive tree', grad: 'from-[#19B8A6] to-[#10B981]', icon: GitBranch },
  { kind: 'data_table', label: 'Data Table', desc: 'Compare key facts', grad: 'from-[#6366F1] to-[#7047EB]', icon: Table2 },
  { kind: 'flashcards', label: 'Flashcards', desc: '3D flip deck', grad: 'from-[#EC4899] to-[#E83E8C]', icon: Layers },
  { kind: 'quiz', label: 'Quiz', desc: 'Graded practice', grad: 'from-[#0EA5E9] to-[#3978F6]', icon: FileQuestion },
];

const SOURCE_ICONS: Record<SourceType, React.ComponentType<{ className?: string }>> = {
  pdf: FileText,
  text: FileText,
  url: Link2,
  image: ImageIcon,
  audio: Headphones,
  note: NotebookPen,
};

const SOURCE_COLORS: Record<SourceType, string> = {
  pdf: 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-900/25',
  text: 'text-[#7047EB] dark:text-[#C4B5FD] bg-[#7047EB]/10 dark:bg-[#7047EB]/20',
  url: 'text-[#3978F6] dark:text-[#60A5FA] bg-[#3978F6]/10 dark:bg-[#3978F6]/20',
  image: 'text-[#E83E8C] dark:text-[#F9A8D4] bg-[#E83E8C]/10 dark:bg-[#E83E8C]/20',
  audio: 'text-[#19B8A6] dark:text-[#5EEAD4] bg-[#19B8A6]/12 dark:bg-[#19B8A6]/20',
  note: 'text-[#D96B27] dark:text-[#FDBA74] bg-[#FF914D]/12 dark:bg-[#FF914D]/20',
};

const NOTEBOOK_EMOJIS = ['📓', '📘', '🧠', '🔬', '🚀', '✨', '📊', '🌍', '🎨', '💡'];

/** Renders grounded assistant text with clickable [1], [2] inline citation pills */
const CitedMarkdown: React.FC<{
  content: string;
  citations?: ChatCitation[];
  onClickCitation: (citation: ChatCitation) => void;
}> = ({ content, citations = [], onClickCitation }) => {
  const tokens = content.split(/(\[\d+\])/g);
  return (
    <div className="text-sm leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
      {tokens.map((tok, i) => {
        const match = tok.match(/^\[(\d+)\]$/);
        if (match) {
          const num = Number(match[1]);
          const found = citations.find((c) => c.number === num);
          if (found) {
            return (
              <button
                key={i}
                type="button"
                onClick={() => onClickCitation(found)}
                title={`${found.sourceTitle}: ${found.excerpt}`}
                className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 mx-0.5 rounded-full text-[10px] font-bold bg-[#7047EB]/15 text-[#7047EB] dark:bg-[#7047EB]/35 dark:text-[#DDD6FE] hover:bg-[#7047EB] hover:text-white transition cursor-pointer align-super"
              >
                {num}
              </button>
            );
          }
        }
        // Render bold segments cleanly without raw HTML injection
        const boldParts = tok.split(/(\*\*[^*]+\*\*)/g);
        return (
          <React.Fragment key={i}>
            {boldParts.map((bp, bi) =>
              bp.startsWith('**') && bp.endsWith('**') ? (
                <strong key={bi} className="font-bold text-[#10152B] dark:text-white">
                  {bp.slice(2, -2)}
                </strong>
              ) : (
                <React.Fragment key={bi}>{bp}</React.Fragment>
              )
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

export const NotebookApp: React.FC = () => {
  const {
    profile,
    language,
    setRoute,
  } = useApp();
  const {
    notebooks,
    activeNotebookId: activeId,
    setActiveNotebookId: setActiveId,
    persistNotebook,
    createNotebook,
    deleteNotebook: bridgeDeleteNotebook,
    getLatestNotebook,
  } = useNotebookBridge();

  const [searchQuery, setSearchQuery] = useState('');
  const [mobilePane, setMobilePane] = useState<'sources' | 'chat' | 'studio'>('chat');

  // Modals / Popovers
  const [showAddSource, setShowAddSource] = useState(false);
  const [addSourceTab, setAddSourceTab] = useState<'upload' | 'url' | 'text' | 'discover'>('upload');
  const [viewingSource, setViewingSource] = useState<NotebookSource | null>(null);
  const [viewingCitation, setViewingCitation] = useState<ChatCitation | null>(null);
  const [viewingArtifact, setViewingArtifact] = useState<NotebookArtifact | null>(null);
  const [showNoteEditor, setShowNoteEditor] = useState(false);
  const [noteDraftTitle, setNoteDraftTitle] = useState('');
  const [noteDraftBody, setNoteDraftBody] = useState('');
  const [showChatConfig, setShowChatConfig] = useState(false);
  const [studioModalTool, setStudioModalTool] = useState<(typeof STUDIO_TOOLS)[number] | null>(null);

  // Async states
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [guideBusy, setGuideBusy] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const [copiedId, setCopiedId] = useState('');

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const recogRef = useRef<{ stop: () => void } | null>(null);

  const liveDetected = useMemo(
    () => (chatInput.trim().length >= 3 ? detectLanguage(chatInput) : null),
    [chatInput]
  );

  const toggleChatMic = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setWorkspaceError('Speech recognition requires Chrome or Edge. You can type your question in any language below.');
      return;
    }
    if (listening && recogRef.current) {
      recogRef.current.stop();
      setListening(false);
      return;
    }
    setWorkspaceError('');
    const recog = new SR();
    recog.lang = getSpeechLocale(language === 'auto' ? liveDetected?.code || 'en' : language);
    recog.interimResults = false;
    recog.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript || '';
      if (transcript) setChatInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recog.onerror = () => setListening(false);
    recog.onend = () => setListening(false);
    recogRef.current = recog;
    recog.start();
    setListening(true);
  };

  const activeNotebook = useMemo(
    () => notebooks.find((n) => n.id === activeId) || null,
    [notebooks, activeId]
  );

  const selectedSources = useMemo(
    () => (activeNotebook ? activeNotebook.sources.filter((s) => s.selected) : []),
    [activeNotebook]
  );

  const getLatestActiveNotebook = (): Notebook | null => {
    if (!activeId) return null;
    return getLatestNotebook(activeId);
  };

  const handleCreateNotebook = () => {
    const emoji = NOTEBOOK_EMOJIS[notebooks.length % NOTEBOOK_EMOJIS.length];
    const nb = createNotebook('Untitled Notebook', emoji);
    setActiveId(nb.id);
    setMobilePane('sources');
    setWorkspaceError('');
  };

  const handleCreateSampleNotebook = () => {
    const now = Date.now();
    const sampleSource: NotebookSource = {
      id: makeNotebookId('src'),
      title: 'Photosynthesis & Cellular Energy (Sample Source)',
      type: 'text',
      content:
        'Photosynthesis is the biological process by which green plants, algae, and certain bacteria convert light energy into chemical energy stored in glucose. Inside plant cells, specialized organelles called chloroplasts contain chlorophyll, a green pigment that absorbs primarily red and blue wavelengths of sunlight while reflecting green light. The overall chemical equation is: 6 CO2 + 6 H2O + Light Energy -> C6H12O6 + 6 O2.\n\nPhotosynthesis occurs in two main stages. First, the light-dependent reactions take place in the thylakoid membranes, where solar energy splits water molecules (photolysis), releasing oxygen gas (O2) and generating energy carriers ATP and NADPH. Second, the Calvin Cycle (light-independent reactions) happens in the stroma, using ATP and NADPH to fix atmospheric carbon dioxide into G3P and glucose.\n\nFactors affecting the rate of photosynthesis include light intensity, carbon dioxide concentration, and temperature. At low light levels, light intensity is the limiting factor; once light saturates, CO2 availability or enzyme temperature limits speed.',
      summary: 'An overview of how plants convert sunlight into glucose via light-dependent reactions and the Calvin Cycle, plus key limiting factors. 🌿',
      keyTopics: ['Chloroplasts', 'Light Reactions', 'Calvin Cycle', 'ATP & NADPH', 'Limiting Factors'],
      selected: true,
      createdAtMs: now,
    };
    const nb: Notebook = {
      id: makeNotebookId('nb'),
      title: 'Photosynthesis Research Notebook',
      emoji: '🌿',
      sources: [sampleSource],
      messages: [],
      guide: {
        title: 'Photosynthesis & Energy Overview',
        summary: 'This starter notebook explores how plants convert light energy into chemical glucose inside chloroplasts through two linked stages: light-dependent reactions and the Calvin Cycle. 🌿✨',
        suggestedQuestions: [
          'What happens during the light-dependent reactions vs the Calvin Cycle?',
          'Which wavelengths of light does chlorophyll absorb?',
          'What factors limit the rate of photosynthesis?',
          'Explain the overall chemical equation for photosynthesis.',
        ],
      },
      artifacts: [],
      chatStyle: 'default',
      customInstruction: '',
      createdAtMs: now,
      updatedAtMs: now,
    };
    persistNotebook(nb);
    setActiveId(nb.id);
    setMobilePane('chat');
  };

  const handleDeleteNotebook = (id: string) => {
    bridgeDeleteNotebook(id);
  };

  const refreshNotebookGuide = async (sourcesList: NotebookSource[], targetNb: Notebook) => {
    const active = sourcesList.filter((s) => s.selected);
    if (!active.length) return;
    setGuideBusy(true);
    try {
      const guide = await apiPost<NotebookGuideData>('/api/notebook/guide', {
        sources: active.map((s) => ({ id: s.id, title: s.title, type: s.type, content: s.content })),
        language,
      });
      persistNotebook({ ...targetNb, sources: sourcesList, guide });
    } catch {
      // Keep existing guide quietly if refresh fails
    } finally {
      setGuideBusy(false);
    }
  };

  const handleAddSource = (source: NotebookSource) => {
    const current = getLatestActiveNotebook();
    if (!current) return;
    const nextSources = [source, ...current.sources];
    const nextTitle = current.title === 'Untitled Notebook' && source.title
      ? source.title.slice(0, 60)
      : current.title;
    const updated = { ...current, title: nextTitle, sources: nextSources };
    persistNotebook(updated);
    if (!current.guide) {
      void refreshNotebookGuide(nextSources, updated);
    }
  };

  const toggleSource = (sourceId: string) => {
    if (!activeNotebook) return;
    const nextSources = activeNotebook.sources.map((s) =>
      s.id === sourceId ? { ...s, selected: !s.selected } : s
    );
    persistNotebook({ ...activeNotebook, sources: nextSources });
  };

  const toggleAllSources = () => {
    if (!activeNotebook) return;
    const allSelected = activeNotebook.sources.every((s) => s.selected);
    const nextSources = activeNotebook.sources.map((s) => ({ ...s, selected: !allSelected }));
    persistNotebook({ ...activeNotebook, sources: nextSources });
  };

  const deleteSource = (sourceId: string) => {
    if (!activeNotebook) return;
    const nextSources = activeNotebook.sources.filter((s) => s.id !== sourceId);
    persistNotebook({ ...activeNotebook, sources: nextSources });
    if (viewingSource?.id === sourceId) setViewingSource(null);
  };

  const sendChat = async (rawText?: string) => {
    if (!activeNotebook) return;
    const q = (rawText ?? chatInput).trim();
    if (!q || chatBusy) return;
    if (!selectedSources.length) {
      setWorkspaceError('Add and select at least one source in the Sources panel to chat.');
      return;
    }
    setWorkspaceError('');
    setChatInput('');
    setMobilePane('chat');

    const userMsg: NotebookChatMessage = {
      id: makeNotebookId('msg'),
      role: 'user',
      content: q,
      createdAtMs: Date.now(),
    };
    const withUser = { ...activeNotebook, messages: [...activeNotebook.messages, userMsg] };
    persistNotebook(withUser);
    setChatBusy(true);

    try {
      const res = await apiPost<{
        answer: string;
        citations: ChatCitation[];
        followUpQuestions: string[];
      }>('/api/notebook/chat', {
        message: q,
        history: withUser.messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
        sources: selectedSources.map((s) => ({ id: s.id, title: s.title, type: s.type, content: s.content })),
        style: activeNotebook.chatStyle,
        customInstruction: activeNotebook.customInstruction,
        language,
      });
      const aiMsg: NotebookChatMessage = {
        id: makeNotebookId('msg'),
        role: 'assistant',
        content: res.answer,
        citations: res.citations,
        followUpQuestions: res.followUpQuestions,
        createdAtMs: Date.now(),
      };
      persistNotebook({ ...withUser, messages: [...withUser.messages, aiMsg] });
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Chat failed. Please try again.');
    } finally {
      setChatBusy(false);
    }
  };

  const handleStudioGenerated = (artifact: NotebookArtifact, addedSource?: NotebookSource) => {
    const current = getLatestActiveNotebook();
    if (!current) return;
    const nextSources = addedSource ? [addedSource, ...current.sources] : current.sources;
    const nextTitle =
      addedSource && current.title === 'Untitled Notebook' && addedSource.title
        ? addedSource.title.slice(0, 60)
        : current.title;
    const updated: Notebook = {
      ...current,
      title: nextTitle,
      sources: nextSources,
      artifacts: [artifact, ...current.artifacts],
    };
    persistNotebook(updated);
    setViewingArtifact(artifact);
    if (addedSource && !current.guide) {
      void refreshNotebookGuide(nextSources, updated);
    }
  };

  const saveMessageAsNote = (msg: NotebookChatMessage) => {
    if (!activeNotebook) return;
    const note: NotebookArtifact = {
      id: makeNotebookId('note'),
      kind: 'note',
      title: `Saved Insight (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
      content: msg.content,
      createdAtMs: Date.now(),
    };
    persistNotebook({ ...activeNotebook, artifacts: [note, ...activeNotebook.artifacts] });
    setCopiedId(`saved-${msg.id}`);
    setTimeout(() => setCopiedId(''), 1800);
  };

  const handleSaveCustomNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNotebook || !noteDraftBody.trim()) return;
    const note: NotebookArtifact = {
      id: makeNotebookId('note'),
      kind: 'note',
      title: noteDraftTitle.trim() || 'Untitled Note',
      content: noteDraftBody.trim(),
      createdAtMs: Date.now(),
    };
    persistNotebook({ ...activeNotebook, artifacts: [note, ...activeNotebook.artifacts] });
    setNoteDraftTitle('');
    setNoteDraftBody('');
    setShowNoteEditor(false);
  };

  const convertArtifactToSource = (art: NotebookArtifact) => {
    if (!activeNotebook) return;
    let body = art.content;
    if (art.kind === 'flashcards' && art.flashcards?.length) {
      body = art.flashcards.map((c) => `Q: ${c.front}\nA: ${c.back}`).join('\n\n');
    } else if (art.kind === 'quiz' && art.quiz?.length) {
      body = art.quiz.map((q) => `Q: ${q.question}\nAnswer: ${q.correctAnswer}\n${q.explanation}`).join('\n\n');
    }
    const newSource: NotebookSource = {
      id: makeNotebookId('src'),
      title: art.title,
      type: 'note',
      content: body.slice(0, 25000),
      summary: `Converted from Studio ${art.kind.replace(/_/g, ' ')}.`,
      keyTopics: ['Studio Note'],
      selected: true,
      createdAtMs: Date.now(),
    };
    persistNotebook({ ...activeNotebook, sources: [newSource, ...activeNotebook.sources] });
    setViewingArtifact(null);
  };

  const deleteArtifact = (id: string) => {
    if (!activeNotebook) return;
    persistNotebook({
      ...activeNotebook,
      artifacts: activeNotebook.artifacts.filter((a) => a.id !== id),
    });
    if (viewingArtifact?.id === id) setViewingArtifact(null);
  };

  const deleteCardFromViewingArtifact = (cardIdx: number) => {
    if (!activeNotebook || !viewingArtifact || !viewingArtifact.flashcards) return;
    const nextCards = viewingArtifact.flashcards.filter((_, i) => i !== cardIdx);
    if (nextCards.length === 0) {
      deleteArtifact(viewingArtifact.id);
      return;
    }
    const updatedArt: NotebookArtifact = {
      ...viewingArtifact,
      flashcards: nextCards,
      content: `${nextCards.length} flashcards in deck.`,
    };
    persistNotebook({
      ...activeNotebook,
      artifacts: activeNotebook.artifacts.map((a) => (a.id === updatedArt.id ? updatedArt : a)),
    });
    setViewingArtifact(updatedArt);
  };

  const filteredNotebooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return notebooks;
    return notebooks.filter((n) => n.title.toLowerCase().includes(q));
  }, [notebooks, searchQuery]);

  /* ------------------ Compact Active Notebook Sub-Bar ------------------ */
  const NotebookSubBar = activeNotebook ? (
    <div className="bg-white dark:bg-[#10152B] border-b border-[#E4E7F5] dark:border-[#222B52] shrink-0">
      <div className="h-12 px-3 sm:px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setActiveId(null)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
            title="Back to All Notebooks"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Notebooks</span>
          </button>
          <span className="text-base leading-none shrink-0">{activeNotebook.emoji || '📓'}</span>
          <input
            type="text"
            value={activeNotebook.title}
            onChange={(e) => persistNotebook({ ...activeNotebook, title: e.target.value })}
            className="min-w-0 w-40 sm:w-72 md:w-96 bg-transparent text-sm font-extrabold text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB] rounded-lg px-2 py-1 truncate"
            aria-label="Notebook title"
          />
        </div>
        <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
          <span>{selectedSources.length} active src · {activeNotebook.artifacts.length} notes</span>
        </div>
      </div>

      {/* All 22 Features Quick Strip Right Beside Notebook */}
      <div className="px-3 sm:px-4 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#7047EB] dark:text-[#C4B5FD] shrink-0 mr-1">
          Features:
        </span>
        {SIDEBAR_STUDY_FEATURES.map((entry) => {
          const meta = FEATURES.find((f) => f.id === entry.id);
          if (!meta) return null;
          const grad = FEATURE_SQUIRCLE_GRADIENTS[entry.id];
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => setRoute(entry.id)}
              title={`Open ${entry.label} beside this notebook`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#161E40] hover:border-[#7047EB] px-2 py-1 text-[11px] font-semibold text-[#10152B] dark:text-slate-200 transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              <span className={`w-4 h-4 rounded-md bg-gradient-to-br ${grad} text-white flex items-center justify-center shrink-0`}>
                <FeatureIcon name={meta.iconName} className="w-2.5 h-2.5" />
              </span>
              {entry.label}
            </button>
          );
        })}
      </div>
    </div>
  ) : null;

  /* =========================================================================
   * VIEW 1: NOTEBOOKS HOME LIBRARY
   * ========================================================================= */
  if (!activeNotebook) {
    return (
      <div className="h-full overflow-y-auto bg-[#F5F6FC] dark:bg-[#0B0F21] text-[#10152B] dark:text-[#F5F6FC]">
        <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-7">
          {/* Welcome Header */}
          <section className="sv-positive-banner rounded-3xl border border-[#7047EB]/20 dark:border-[#7047EB]/35 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD]">
                <Sparkles className="w-3.5 h-3.5" />
                {profile?.isGuest ? 'Guest Notebook Library · Saved Locally' : `${profile?.displayName || 'Your'} Cloud Notebook Library`}
              </div>
              <h1 className="mt-1.5 text-2xl sm:text-4xl font-extrabold tracking-tight text-[#10152B] dark:text-white">
                Welcome to <span className="sv-gradient-text">STUDYVERSE Notebook</span>
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-xl">
                Upload PDFs, websites, images, audio, or notes — get instant source-grounded chat with clickable citations, 2-host Audio Overviews, Mind Maps, Study Guides, Quizzes, and Flashcards.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleCreateSampleNotebook}
                className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white sv-guest-btn hover:opacity-95 shadow-sm cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                Try Sample Notebook
              </button>
              <button
                type="button"
                onClick={handleCreateNotebook}
                className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white sv-gradient-bg hover:opacity-95 shadow-md cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Create New Notebook
              </button>
            </div>
          </section>

          {/* Search & List */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 className="text-lg font-extrabold text-[#10152B] dark:text-white">
              My Notebooks ({notebooks.length})
            </h2>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notebooks..."
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* Create Card */}
            <button
              type="button"
              onClick={handleCreateNotebook}
              className="group min-h-[168px] rounded-2xl border-2 border-dashed border-[#7047EB]/35 hover:border-[#7047EB] bg-white/70 dark:bg-[#131936]/70 p-6 flex flex-col items-center justify-center gap-3 text-center transition cursor-pointer"
            >
              <span className="sv-squircle-icon w-13 h-13 sv-gradient-bg text-white flex items-center justify-center shadow-md">
                <Plus className="w-6 h-6" />
              </span>
              <span className="text-sm font-extrabold text-[#10152B] dark:text-white group-hover:text-[#7047EB] dark:group-hover:text-[#C4B5FD]">
                Create new notebook
              </span>
            </button>

            {filteredNotebooks.map((nb, idx) => {
              const cardTints = [
                'from-[#7047EB]/10 via-white to-white dark:from-[#7047EB]/22 dark:via-[#131936] dark:to-[#131936]',
                'from-[#19B8A6]/12 via-white to-white dark:from-[#19B8A6]/22 dark:via-[#131936] dark:to-[#131936]',
                'from-[#E83E8C]/10 via-white to-white dark:from-[#E83E8C]/20 dark:via-[#131936] dark:to-[#131936]',
                'from-[#FF914D]/12 via-white to-white dark:from-[#FF914D]/20 dark:via-[#131936] dark:to-[#131936]',
              ];
              return (
                <div
                  key={nb.id}
                  className={`group min-h-[168px] rounded-2xl bg-gradient-to-br ${cardTints[idx % cardTints.length]} border border-[#E4E7F5] dark:border-[#222B52] hover:border-[#7047EB]/60 p-5 flex flex-col justify-between shadow-sm transition`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => { setActiveId(nb.id); setMobilePane(nb.sources.length ? 'chat' : 'sources'); }}
                      className="text-left flex-1 cursor-pointer min-w-0"
                    >
                      <span className="text-3xl leading-none block mb-3">{nb.emoji || '📓'}</span>
                      <h3 className="text-base font-extrabold text-[#10152B] dark:text-white group-hover:text-[#7047EB] dark:group-hover:text-[#C4B5FD] line-clamp-2">
                        {nb.title}
                      </h3>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteNotebook(nb.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer shrink-0"
                      title="Delete notebook"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="pt-4 mt-4 border-t border-[#E4E7F5]/80 dark:border-[#222B52] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="tabular-nums font-medium">
                      {nb.sources.length} source{nb.sources.length === 1 ? '' : 's'} · {nb.artifacts.length} studio note{nb.artifacts.length === 1 ? '' : 's'}
                    </span>
                    <button
                      type="button"
                      onClick={() => { setActiveId(nb.id); setMobilePane(nb.sources.length ? 'chat' : 'sources'); }}
                      className="font-bold text-[#7047EB] dark:text-[#C4B5FD] inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      Open <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </main>
      </div>
    );
  }

  /* =========================================================================
   * VIEW 2: 3-PANE GEMINI NOTEBOOK WORKSPACE
   * ========================================================================= */
  return (
    <div className="h-full flex flex-col bg-[#F5F6FC] dark:bg-[#0B0F21] text-[#10152B] dark:text-[#F5F6FC] overflow-hidden">
      {NotebookSubBar}

      {/* Mobile Pane Switcher */}
      <div className="lg:hidden grid grid-cols-3 gap-1 p-2 bg-white dark:bg-[#10152B] border-b border-[#E4E7F5] dark:border-[#222B52]">
        {[
          { id: 'sources' as const, label: `Sources (${activeNotebook.sources.length})` },
          { id: 'chat' as const, label: 'Chat' },
          { id: 'studio' as const, label: `Studio (${activeNotebook.artifacts.length})` },
        ].map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setMobilePane(p.id)}
            className={`py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              mobilePane === p.id
                ? 'sv-gradient-bg text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 bg-[#F5F6FC] dark:bg-[#0B0F21]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {workspaceError && (
        <div className="mx-3 mt-2 rounded-xl bg-rose-50 dark:bg-rose-900/25 border border-rose-200 dark:border-rose-800 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2">
          <span>{workspaceError}</span>
          <button type="button" onClick={() => setWorkspaceError('')} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* 3-Pane Body */}
      <div className="flex-1 min-h-0 grid lg:grid-cols-12 gap-3 p-3 overflow-hidden">
        {/* ---------- LEFT PANE: SOURCES ---------- */}
        <aside
          className={`${mobilePane === 'sources' ? 'flex' : 'hidden'} lg:flex lg:col-span-3 flex-col min-h-0 rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] overflow-hidden shadow-sm`}
        >
          <div className="px-4 py-3 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#10152B] dark:text-white">Sources</h2>
            <span className="text-[11px] font-bold text-[#7047EB] dark:text-[#C4B5FD] tabular-nums">
              {selectedSources.length}/{activeNotebook.sources.length}
            </span>
          </div>

          <div className="p-3 grid grid-cols-2 gap-2 border-b border-[#E4E7F5] dark:border-[#222B52]">
            <button
              type="button"
              onClick={() => { setAddSourceTab('upload'); setShowAddSource(true); }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold text-white sv-gradient-bg hover:opacity-95 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Source
            </button>
            <button
              type="button"
              onClick={() => { setAddSourceTab('discover'); setShowAddSource(true); }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold text-white sv-guest-btn hover:opacity-95 cursor-pointer shadow-xs"
            >
              <Globe className="w-3.5 h-3.5" />
              Discover
            </button>
          </div>

          {activeNotebook.sources.length > 0 && (
            <button
              type="button"
              onClick={toggleAllSources}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between hover:bg-[#F5F6FC] dark:hover:bg-white/5 cursor-pointer"
            >
              <span>Select all sources</span>
              {activeNotebook.sources.every((s) => s.selected)
                ? <CheckSquare className="w-4 h-4 text-[#7047EB]" />
                : <Square className="w-4 h-4 text-slate-400" />}
            </button>
          )}

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {activeNotebook.sources.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4">
                <span className="sv-squircle-icon w-12 h-12 bg-[#7047EB]/12 text-[#7047EB] dark:text-[#C4B5FD] flex items-center justify-center mb-3">
                  <FileText className="w-6 h-6" />
                </span>
                <p className="text-xs font-bold text-[#10152B] dark:text-white">Saved sources will appear here</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Add PDFs, websites, copied text, handwritten photos, or audio recordings.
                </p>
              </div>
            ) : (
              activeNotebook.sources.map((src) => {
                const Icon = SOURCE_ICONS[src.type];
                return (
                  <div
                    key={src.id}
                    className={`rounded-xl border p-2.5 flex items-center gap-2 transition ${
                      src.selected
                        ? 'border-[#7047EB]/35 bg-[#7047EB]/5 dark:bg-[#7047EB]/15'
                        : 'border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#0B0F21]/50 opacity-70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSource(src.id)}
                      className="shrink-0 cursor-pointer"
                      aria-label={src.selected ? 'Deselect source' : 'Select source'}
                    >
                      {src.selected
                        ? <CheckSquare className="w-4 h-4 text-[#7047EB] dark:text-[#C4B5FD]" />
                        : <Square className="w-4 h-4 text-slate-400" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewingSource(src)}
                      className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                    >
                      <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${SOURCE_COLORS[src.type]}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#10152B] dark:text-white truncate">{src.title}</div>
                        <div className="text-[10px] text-slate-500 uppercase tracking-wide">{src.type}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSource(src.id)}
                      className="p-1 rounded text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                      aria-label="Remove source"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* ---------- CENTER PANE: GROUNDED CHAT ---------- */}
        <section
          className={`${mobilePane === 'chat' ? 'flex' : 'hidden'} lg:flex lg:col-span-6 flex-col min-h-0 rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] overflow-hidden shadow-sm relative`}
        >
          <div className="px-4 py-3 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#7047EB] dark:text-[#C4B5FD]" />
              <h2 className="text-sm font-extrabold text-[#10152B] dark:text-white">Chat</h2>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                · {activeNotebook.chatStyle}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {activeNotebook.sources.length > 0 && (
                <button
                  type="button"
                  disabled={guideBusy}
                  onClick={() => void refreshNotebookGuide(activeNotebook.sources, activeNotebook)}
                  className="text-[11px] font-bold text-[#7047EB] dark:text-[#C4B5FD] hover:underline cursor-pointer px-2 py-1"
                >
                  {guideBusy ? 'Updating...' : 'Refresh Guide'}
                </button>
              )}
              {activeNotebook.messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => persistNotebook({ ...activeNotebook, messages: [] })}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer"
                  title="Clear chat"
                  aria-label="Clear chat"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowChatConfig(!showChatConfig)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                title="Configure Chat"
              >
                <Settings2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {showChatConfig && (
            <div className="p-4 bg-[#F5F6FC] dark:bg-[#0B0F21] border-b border-[#E4E7F5] dark:border-[#222B52] space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {(['default', 'learning', 'concise', 'detailed'] as ChatStyle[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => persistNotebook({ ...activeNotebook, chatStyle: st })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                      activeNotebook.chatStyle === st
                        ? 'sv-gradient-bg text-white'
                        : 'bg-white dark:bg-[#131936] text-slate-600 dark:text-slate-300 border border-[#E4E7F5] dark:border-[#222B52]'
                    }`}
                  >
                    {st === 'learning' ? 'Learning Guide' : st}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={activeNotebook.customInstruction}
                onChange={(e) => persistNotebook({ ...activeNotebook, customInstruction: e.target.value })}
                placeholder="Optional custom goal (e.g., explain like I am preparing for a debate)"
                className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] px-3 py-2 text-xs text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
              />
            </div>
          )}

          {/* Messages & Notebook Guide */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
            {activeNotebook.sources.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6">
                <div className="sv-squircle-icon w-16 h-16 sv-gradient-bg text-white flex items-center justify-center shadow-lg mb-4">
                  <Sparkles className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-extrabold text-[#10152B] dark:text-white">
                  Add a source to get started
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-md">
                  Upload PDFs, paste notes, add a website URL, transcribe audio, or discover web sources — then chat with inline citations, generate an Audio Overview podcast, or build a Mind Map!
                </p>
                <button
                  type="button"
                  onClick={() => { setAddSourceTab('upload'); setShowAddSource(true); }}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white sv-gradient-bg hover:opacity-95 shadow-md cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Upload Your First Source
                </button>
              </div>
            ) : (
              <>
                {/* Notebook Guide Card */}
                <div className="sv-positive-banner rounded-2xl border border-[#7047EB]/20 dark:border-[#7047EB]/35 p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{activeNotebook.emoji || '📓'}</span>
                    <div>
                      <h3 className="text-base font-extrabold text-[#10152B] dark:text-white">
                        {activeNotebook.guide?.title || activeNotebook.title}
                      </h3>
                      <p className="text-[11px] font-semibold text-[#7047EB] dark:text-[#C4B5FD] tabular-nums">
                        {activeNotebook.sources.length} source{activeNotebook.sources.length === 1 ? '' : 's'} · Grounded Notebook Guide
                      </p>
                    </div>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    {activeNotebook.guide?.summary ||
                      'Your sources are ready! Ask any question below and click numbered badges to inspect the exact supporting quote.'}
                  </p>
                  {activeNotebook.guide?.suggestedQuestions && activeNotebook.guide.suggestedQuestions.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {activeNotebook.guide.suggestedQuestions.map((sq) => (
                        <button
                          key={sq}
                          type="button"
                          onClick={() => void sendChat(sq)}
                          className="text-left rounded-xl bg-white/90 dark:bg-[#10152B]/80 border border-[#7047EB]/25 hover:border-[#7047EB] px-3 py-2 text-xs font-semibold text-[#10152B] dark:text-slate-100 transition cursor-pointer"
                        >
                          {sq}
                        </button>
                      ))}
                    </div>
                  )}
                  {activeNotebook.messages.length === 0 && (
                    <div className="pt-2 border-t border-[#7047EB]/15 space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Try asking in English, Hinglish, Hindi or Kannada
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {CHAT_EXAMPLE_PROMPTS.map((ep) => (
                          <button
                            key={ep}
                            type="button"
                            onClick={() => void sendChat(ep)}
                            className="rounded-lg bg-white/90 dark:bg-[#10152B]/80 border border-[#E4E7F5] dark:border-[#222B52] hover:border-[#19B8A6] px-2.5 py-1 text-[11px] font-semibold text-[#10152B] dark:text-slate-200 transition cursor-pointer"
                          >
                            {ep}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Chat Thread */}
                {activeNotebook.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl p-4 space-y-2.5 ${
                        msg.role === 'user'
                          ? 'sv-gradient-bg text-white shadow-sm'
                          : 'bg-[#F5F6FC] dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52]'
                      }`}
                    >
                      {msg.role === 'user' ? (
                        <p className="text-sm font-medium leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                      ) : (
                        <>
                          <CitedMarkdown
                            content={msg.content}
                            citations={msg.citations}
                            onClickCitation={(c) => setViewingCitation(c)}
                          />
                          {msg.citations && msg.citations.length > 0 && (
                            <div className="pt-2 border-t border-[#E4E7F5] dark:border-[#222B52] flex flex-wrap gap-1.5">
                              {msg.citations.map((c) => (
                                <button
                                  key={`${msg.id}-c-${c.number}`}
                                  type="button"
                                  onClick={() => setViewingCitation(c)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] hover:border-[#7047EB] px-2 py-1 text-[10px] font-bold text-[#7047EB] dark:text-[#C4B5FD] cursor-pointer max-w-[200px]"
                                >
                                  <span>[{c.number}]</span>
                                  <span className="truncate">{c.sourceTitle}</span>
                                </button>
                              ))}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => saveMessageAsNote(msg)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#19B8A6] hover:underline cursor-pointer"
                            >
                              {copiedId === `saved-${msg.id}` ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                              {copiedId === `saved-${msg.id}` ? 'Saved to Note' : 'Save to note'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(msg.content);
                                setCopiedId(msg.id);
                                setTimeout(() => setCopiedId(''), 1500);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-[#10152B] dark:hover:text-white cursor-pointer"
                            >
                              {copiedId === msg.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              {copiedId === msg.id ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                          {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {msg.followUpQuestions.map((fq) => (
                                <button
                                  key={fq}
                                  type="button"
                                  onClick={() => void sendChat(fq)}
                                  className="text-[11px] font-semibold rounded-lg border border-[#7047EB]/25 bg-white dark:bg-[#131936] px-2.5 py-1 text-[#10152B] dark:text-slate-200 hover:border-[#7047EB] cursor-pointer text-left"
                                >
                                  {fq}
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}

                {chatBusy && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl bg-[#F5F6FC] dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52] px-4 py-3 flex items-center gap-2 text-xs font-semibold text-[#7047EB] dark:text-[#C4B5FD]">
                      <CursorClickLoader size="sm" />
                      Reading {selectedSources.length} source{selectedSources.length === 1 ? '' : 's'}...
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </>
            )}
          </div>

          {/* Chat Composer */}
          <form
            onSubmit={(e) => { e.preventDefault(); void sendChat(); }}
            className="p-3 border-t border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] space-y-1.5"
          >
            <div className="flex items-center gap-1.5 sm:gap-2 rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2 sm:px-3 py-2 focus-within:ring-2 focus-within:ring-[#7047EB]">
              <button
                type="button"
                onClick={() => { setAddSourceTab('upload'); setShowAddSource(true); }}
                className="w-8 h-8 rounded-xl text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/12 flex items-center justify-center shrink-0 cursor-pointer"
                title="Upload PDF, image, audio, or text source"
                aria-label="Upload source"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleChatMic}
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition ${
                  listening
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-[#7047EB]/12'
                }`}
                title={listening ? 'Stop listening' : 'Speak question'}
                aria-label={listening ? 'Stop listening' : 'Speak question'}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  listening
                    ? 'Listening...'
                    : selectedSources.length
                    ? 'Ask in English, Hinglish, Kannada, Hindi...'
                    : 'Upload a source to start chatting...'
                }
                className="flex-1 bg-transparent text-sm text-[#10152B] dark:text-white focus:outline-none min-w-0"
              />
              <span className="hidden sm:inline text-[11px] font-bold text-slate-400 tabular-nums whitespace-nowrap">
                {selectedSources.length} src
              </span>
              <button
                type="submit"
                disabled={chatBusy || !chatInput.trim() || !selectedSources.length}
                className="w-9 h-9 rounded-xl sv-gradient-bg text-white flex items-center justify-center shrink-0 hover:opacity-95 disabled:opacity-45 cursor-pointer shadow-xs"
                aria-label="Send message"
              >
                {chatBusy ? <CursorClickLoader size="xs" tone="light" /> : <Send className="w-4 h-4" />}
              </button>
            </div>
            {liveDetected && language === 'auto' && (
              <div className="px-2 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-[#19B8A6]" />
                Detected: <strong className="text-[#19B8A6]">{liveDetected.label}</strong>
                {liveDetected.isRomanized ? ' · Answers remain grounded in selected sources' : ''}
              </div>
            )}
          </form>
        </section>

        {/* ---------- RIGHT PANE: STUDIO ---------- */}
        <aside
          className={`${mobilePane === 'studio' ? 'flex' : 'hidden'} lg:flex lg:col-span-3 flex-col min-h-0 rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] overflow-hidden shadow-sm`}
        >
          <div className="px-4 py-3 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#10152B] dark:text-white">Studio</h2>
            <span className="text-[11px] font-bold text-[#19B8A6]">Audio · Maps · Notes</span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            {/* Audio Overview Card */}
            <AudioOverviewCard
              selectedSources={selectedSources}
              language={language}
              overview={activeNotebook.audioOverview}
              onAddSource={handleAddSource}
              onRequestUpload={() => {
                setAddSourceTab('text');
                setShowAddSource(true);
              }}
              onSaveOverview={(audioOverview: AudioOverviewData) => {
                const current = getLatestActiveNotebook();
                if (!current) return;
                persistNotebook({ ...current, audioOverview });
              }}
            />

            {/* 8 Studio Generators (click to use selected sources or upload new content) */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-2 px-1">
                Create Output · Upload or Sources
              </div>
              <div className="grid grid-cols-2 gap-2">
                {STUDIO_TOOLS.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.kind}
                      type="button"
                      onClick={() => setStudioModalTool(tool)}
                      className="group rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] hover:border-[#7047EB]/60 p-2.5 text-left transition flex items-center gap-2 cursor-pointer"
                    >
                      <span className={`sv-squircle-icon w-8 h-8 bg-gradient-to-br ${tool.grad} text-white flex items-center justify-center shrink-0 shadow-xs`}>
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-[#10152B] dark:text-white truncate">{tool.label}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{tool.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Notes & Saved Studio Artifacts */}
            <div className="space-y-2 pt-2 border-t border-[#E4E7F5] dark:border-[#222B52]">
              <div className="flex items-center justify-between px-1">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  Notes ({activeNotebook.artifacts.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShowNoteEditor(!showNoteEditor)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#7047EB] dark:text-[#C4B5FD] hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add note
                </button>
              </div>

              {showNoteEditor && (
                <form onSubmit={handleSaveCustomNote} className="rounded-xl border border-[#7047EB]/30 bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 space-y-2">
                  <input
                    type="text"
                    value={noteDraftTitle}
                    onChange={(e) => setNoteDraftTitle(e.target.value)}
                    placeholder="Note title"
                    className="w-full rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] px-2.5 py-1.5 text-xs focus:outline-none"
                  />
                  <textarea
                    rows={3}
                    value={noteDraftBody}
                    onChange={(e) => setNoteDraftBody(e.target.value)}
                    placeholder="Write your note..."
                    className="w-full rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] px-2.5 py-1.5 text-xs focus:outline-none"
                    required
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowNoteEditor(false)}
                      className="text-xs font-semibold text-slate-500 px-2 py-1 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg px-3 py-1 text-xs font-bold text-white sv-gradient-bg cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </form>
              )}

              {activeNotebook.artifacts.length === 0 ? (
                <p className="text-center text-[11px] text-slate-500 dark:text-slate-400 py-5 px-2">
                  Saved chat answers, Study Guides, Mind Maps, Flashcards, and Quizzes will appear here.
                </p>
              ) : (
                activeNotebook.artifacts.map((art) => (
                  <div
                    key={art.id}
                    className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-2.5 flex items-center justify-between gap-2 hover:border-[#7047EB]/45 transition"
                  >
                    <button
                      type="button"
                      onClick={() => setViewingArtifact(art)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="text-xs font-bold text-[#10152B] dark:text-white truncate">{art.title}</div>
                      <div className="text-[10px] text-slate-500 capitalize">{art.kind.replace(/_/g, ' ')}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteArtifact(art.id)}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                      aria-label="Delete artifact"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* =====================================================================
       * MODALS: Add Source, Source Viewer, Citation Viewer, Artifact Viewer
       * ===================================================================== */}
      {showAddSource && (
        <AddSourceModal
          initialTab={addSourceTab}
          language={language}
          onClose={() => setShowAddSource(false)}
          onAdd={handleAddSource}
        />
      )}

      {studioModalTool && (
        <StudioGenerateModal
          toolKind={studioModalTool.kind}
          toolLabel={studioModalTool.label}
          toolDesc={studioModalTool.desc}
          toolGrad={studioModalTool.grad}
          selectedSources={selectedSources}
          language={language}
          onClose={() => setStudioModalTool(null)}
          onSourceAdded={handleAddSource}
          onGenerated={handleStudioGenerated}
        />
      )}

      {viewingSource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0F21]/70 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[85vh] rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] shadow-2xl overflow-hidden flex flex-col">
            <div className="sv-top-stripe h-1 w-full shrink-0" />
            <div className="px-6 py-4 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-extrabold text-[#10152B] dark:text-white truncate">{viewingSource.title}</h3>
                {viewingSource.url && (
                  <a href={viewingSource.url} target="_blank" rel="noreferrer" className="text-xs text-[#3978F6] hover:underline truncate block">
                    {viewingSource.url}
                  </a>
                )}
              </div>
              <button type="button" onClick={() => setViewingSource(null)} className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              <div className="rounded-2xl bg-[#7047EB]/8 dark:bg-[#7047EB]/20 border border-[#7047EB]/20 p-4 space-y-2">
                <div className="text-xs font-extrabold text-[#7047EB] dark:text-[#C4B5FD]">Source Guide</div>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{viewingSource.summary}</p>
                {viewingSource.keyTopics?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {viewingSource.keyTopics.map((topic) => (
                      <span key={topic} className="text-[11px] font-semibold px-2.5 py-0.5 rounded-lg bg-white dark:bg-[#10152B] text-[#7047EB] dark:text-[#C4B5FD]">
                        {topic}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {viewingSource.content}
              </div>
            </div>
          </div>
        </div>
      )}

      {viewingCitation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0F21]/70 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] shadow-2xl overflow-hidden">
            <div className="sv-top-stripe h-1 w-full" />
            <div className="px-6 py-4 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[#10152B] dark:text-white truncate">
                Citation [{viewingCitation.number}] · {viewingCitation.sourceTitle}
              </h3>
              <button type="button" onClick={() => setViewingCitation(null)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <blockquote className="rounded-xl bg-[#7047EB]/8 dark:bg-[#7047EB]/20 border-l-4 border-[#7047EB] p-4 text-sm text-slate-800 dark:text-slate-100 italic leading-relaxed">
                &ldquo;{viewingCitation.excerpt}&rdquo;
              </blockquote>
              <button
                type="button"
                onClick={() => {
                  const found = activeNotebook.sources.find((s) => s.id === viewingCitation.sourceId);
                  setViewingCitation(null);
                  if (found) setViewingSource(found);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white sv-gradient-bg cursor-pointer"
              >
                Open Full Source <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {viewingArtifact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0F21]/70 backdrop-blur-sm">
          <div className="w-full max-w-3xl max-h-[88vh] rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] shadow-2xl overflow-hidden flex flex-col">
            <div className="sv-top-stripe h-1 w-full shrink-0" />
            <div className="px-6 py-4 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#7047EB] dark:text-[#C4B5FD]">
                  {viewingArtifact.kind.replace(/_/g, ' ')}
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-[#10152B] dark:text-white truncate">
                  {viewingArtifact.title}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => convertArtifactToSource(viewingArtifact)}
                  className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold text-white sv-guest-btn hover:opacity-95 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Convert to source
                </button>
                <button
                  type="button"
                  onClick={() => deleteArtifact(viewingArtifact.id)}
                  className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold border border-rose-200 dark:border-rose-800/70 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer whitespace-nowrap"
                  title="Delete this Studio item"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setViewingArtifact(null)}
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-6 overflow-y-auto">
              {viewingArtifact.kind === 'mind_map' && viewingArtifact.mindMap ? (
                <MindMapView
                  data={viewingArtifact.mindMap}
                  onAskConcept={(prompt) => {
                    setViewingArtifact(null);
                    void sendChat(prompt);
                  }}
                />
              ) : viewingArtifact.kind === 'flashcards' && viewingArtifact.flashcards ? (
                <StudioFlashcardsView
                  cards={viewingArtifact.flashcards}
                  onDeleteCard={deleteCardFromViewingArtifact}
                />
              ) : viewingArtifact.kind === 'quiz' && viewingArtifact.quiz ? (
                <StudioQuizView questions={viewingArtifact.quiz} />
              ) : viewingArtifact.kind === 'data_table' && viewingArtifact.tableData ? (
                <StudioDataTableView data={viewingArtifact.tableData} />
              ) : (
                <MarkdownView content={viewingArtifact.content} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
