import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookmarkPlus,
  Check,
  Copy,
  Flame,
  Gamepad2,
  GitBranch,
  NotebookPen,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Target,
  Trash2,
  Trophy,
  Volume2,
  Zap,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SUBJECTS } from '../../data/catalog';
import { apiPost } from '../../lib/api';
import {
  detectLanguage,
  getSpeechLocale,
  LANGUAGE_OPTIONS,
} from '../../lib/multilingual';
import { MarkdownView } from '../../components/MarkdownView';
import { StudyverseSpinner } from '../../components/Brand';
import { MindMapView } from '../../components/notebook/StudioArtifactViews';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import { useNotebookBridge } from '../../context/NotebookBridgeContext';
import type { MindMapNode } from '../../types/notebook';
import type { LanguageCode } from '../../types/studyverse';

const COUNT_PRESETS = [1, 5, 10, 15, 20, 25];

/* =========================================================================
 * 1. SMART SUMMARIZER & 2. AI NOTES GENERATOR
 * ========================================================================= */
export const SmartTextToolPage: React.FC<{ tool: 'summarize' | 'notes' }> = ({ tool }) => {
  const { profile, language, setLanguage, saveNote, recordStudyActivity } = useApp();
  const { registerLatestDraft } = useNotebookBridge();
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [style, setStyle] = useState(tool === 'notes' ? 'short' : 'short');
  const [pointCount, setPointCount] = useState(5);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [result, setResult] = useState<{ title: string; output: string; keyPoints: string[] } | null>(null);

  useEffect(() => {
    setResult(null);
    setStyle('short');
    setError('');
  }, [tool]);

  const detected = useMemo(() => (content.trim() ? detectLanguage(content) : null), [content]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (content.trim().length < 15) {
      setError('Please paste at least a short sentence of text content.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiPost<{ title: string; output: string; keyPoints: string[] }>('/api/ai/smart-tool', {
        tool,
        title: title.trim(),
        content: content.trim(),
        style,
        gradeLevel: profile?.gradeLevel || 10,
        language,
        pointCount: Math.max(1, Math.min(25, Math.round(Number(pointCount) || 5))),
      });
      setResult(res);
      registerLatestDraft({
        title: res.title,
        content: res.output,
        saveAs: 'both',
        sourceType: 'note',
        artifactKind: tool === 'notes' ? 'study_guide' : 'briefing_doc',
        featureLabel: tool === 'notes' ? 'AI Notes Generator' : 'Smart Summarizer',
      });
      void recordStudyActivity(5, 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const speak = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[*#`_]/g, '').slice(0, 1500));
    u.lang = getSpeechLocale(language === 'auto' ? detected?.code : language);
    window.speechSynthesis.speak(u);
  };

  const styleOptions =
    tool === 'notes'
      ? [
          { id: 'short', label: 'Short Revision Notes' },
          { id: 'cornell', label: 'Cornell Notes' },
          { id: 'cheatsheet', label: 'Exam Cheat Sheet' },
          { id: 'definitions', label: 'Key Definitions' },
        ]
      : [
          { id: 'short', label: 'Concise Summary' },
          { id: 'exam', label: 'Exam Focus' },
          { id: 'eli5', label: 'Simple Words' },
          { id: 'detailed', label: 'Detailed Summary' },
        ];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="sv-squircle-icon w-11 h-11 sv-gradient-bg text-white flex items-center justify-center shadow-md">
              {tool === 'notes' ? <NotebookPen className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
            </span>
            <div>
              <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">
                {tool === 'notes' ? 'AI Notes Generator' : 'Smart Summarizer'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Paste your notes or study text — get grounded output in English, Hinglish, Kannada, or any language.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs font-semibold cursor-pointer"
            >
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs font-bold cursor-pointer"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>{opt.label}</option>
              ))}
            </select>
          </div>
        </div>

        <form onSubmit={(e) => void handleGenerate(e)} className="space-y-4">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Optional title (e.g., Chapter 4: Photosynthesis)"
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm"
          />

          <div className="flex flex-wrap gap-2">
            {styleOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStyle(opt.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  style === opt.id
                    ? 'sv-gradient-bg text-white border-transparent'
                    : 'border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              How many key takeaways do you want to create?
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {COUNT_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPointCount(n)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer tabular-nums ${
                    pointCount === n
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
                  max={25}
                  value={pointCount}
                  onChange={(e) => setPointCount(Math.max(1, Math.min(25, Math.round(Number(e.target.value) || 1))))}
                  className="w-20 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-1.5 text-xs font-bold text-[#10152B] dark:text-white tabular-nums"
                  aria-label="Custom number of key takeaways"
                />
                <span className="text-[11px] text-slate-400">(1–25)</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <textarea
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder='Paste chapter content or write a prompt like "Is chapter ko easy words mein samjhao"...'
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-4 text-sm focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
              required
            />
          </div>
          {detected && language === 'auto' && (
            <p className="text-[11px] font-bold text-[#7047EB] dark:text-[#C4B5FD]">
              Detected: {detected.label}
            </p>
          )}

          {error && <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white sv-gradient-bg hover:opacity-95 disabled:opacity-50 cursor-pointer shadow-sm"
            >
              <Sparkles className="w-4 h-4" />
              {tool === 'notes' ? 'Generate Notes' : 'Summarize Now'}
            </button>
            {loading && <StudyverseSpinner size="sm" label="Analyzing your content..." />}
          </div>
        </form>
      </div>

      {result && (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E4E7F5] dark:border-[#222B52]">
            <h3 className="text-lg font-extrabold text-[#10152B] dark:text-white">{result.title}</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => speak(result.output)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-3 py-1.5 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" /> Listen
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(result.output);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await saveNote({
                    title: result.title,
                    subject,
                    source: 'manual',
                    content: result.output,
                  });
                  setSavedMsg('Saved to Offline Notes!');
                  setTimeout(() => setSavedMsg(''), 2500);
                }}
                className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold text-white sv-guest-btn cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> Save Offline
              </button>
              <SaveToNotebookButton
                draft={{
                  title: result.title,
                  content: result.output,
                  saveAs: 'both',
                  sourceType: 'note',
                  artifactKind: tool === 'notes' ? 'study_guide' : 'briefing_doc',
                  featureLabel: tool === 'notes' ? 'AI Notes Generator' : 'Smart Summarizer',
                }}
              />
            </div>
          </div>

          {savedMsg && <p className="text-xs font-semibold text-emerald-600">{savedMsg}</p>}
          <MarkdownView content={result.output} />

          {result.keyPoints?.length > 0 && (
            <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-4">
              <div className="text-xs font-extrabold text-[#7047EB] dark:text-[#C4B5FD] mb-2">Key Takeaways</div>
              <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                {result.keyPoints.map((kp, i) => (
                  <li key={i}>{kp}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* =========================================================================
 * 3. MIND MAP GENERATOR
 * ========================================================================= */
export const MindMapGeneratorPage: React.FC = () => {
  const { language, setLanguage, setRoute, recordStudyActivity } = useApp();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [pairQ, setPairQ] = useState('');
  const [pairA, setPairA] = useState('');
  const [branchCount, setBranchCount] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mindMap, setMindMap] = useState<MindMapNode | null>(null);

  const handleAddPairToMap = () => {
    const q = pairQ.trim();
    const a = pairA.trim();
    if (!q && !a) return;
    const block = `Question: ${q || '(Concept)'}\nAnswer: ${a || '(Details)'}`;
    setContent((prev) => (prev.trim() ? `${prev.trim()}\n\n${block}` : block));
    setPairQ('');
    setPairA('');
    setError('');
  };

  const handleBuild = async (e: React.FormEvent) => {
    e.preventDefault();
    const combined =
      pairQ.trim() || pairA.trim()
        ? `${content.trim()}${content.trim() ? '\n\n' : ''}Question: ${pairQ.trim()}\nAnswer: ${pairA.trim()}`
        : content.trim();
    if (combined.length < 10) {
      setError('Enter a topic, paste notes, or add a Question & Answer pair to build a Mind Map.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await apiPost<{ title: string; mindMap?: MindMapNode }>('/api/notebook/studio', {
        type: 'mind_map',
        sources: [{ id: 'mm-src', title: title.trim() || 'Mind Map Input', type: 'text', content: combined }],
        count: Math.max(1, Math.min(25, Math.round(Number(branchCount) || 5))),
        language,
      });
      if (!res.mindMap) throw new Error('Could not build mind map.');
      setMindMap(res.mindMap);
      void recordStudyActivity(5, 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mind map generation failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="sv-squircle-icon w-11 h-11 bg-gradient-to-br from-[#19B8A6] to-[#10B981] text-white flex items-center justify-center shadow-md">
              <GitBranch className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">Mind Map Generator</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Paste notes or add separate Question &amp; Answer pairs to generate an interactive concept tree.
              </p>
            </div>
          </div>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as LanguageCode)}
            className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs font-bold cursor-pointer"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>{opt.label}</option>
            ))}
          </select>
        </div>

        <form onSubmit={(e) => void handleBuild(e)} className="space-y-4">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Central topic (optional, e.g., Photosynthesis)"
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm"
          />

          {/* Separate Question & Answer Paste Builder for Mind Maps */}
          <div className="rounded-xl border border-[#19B8A6]/30 bg-[#19B8A6]/5 dark:bg-[#19B8A6]/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#0F9486] dark:text-[#5EEAD4]">
                Add Separate Question &amp; Answer (Optional)
              </span>
              <button
                type="button"
                onClick={handleAddPairToMap}
                disabled={!pairQ.trim() && !pairA.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#19B8A6] text-white px-3 py-1.5 text-xs font-bold disabled:opacity-45 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add to Mind Map
              </button>
            </div>
            <div className="grid md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#7047EB] dark:text-[#C4B5FD]">
                  Question / Concept (Paste separately)
                </label>
                <textarea
                  rows={2}
                  value={pairQ}
                  onChange={(e) => setPairQ(e.target.value)}
                  placeholder="Paste question or key concept..."
                  className="w-full rounded-xl border border-[#7047EB]/30 bg-white dark:bg-[#0B0F21] p-2.5 text-xs sm:text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#0F9486] dark:text-[#5EEAD4]">
                  Answer / Details (Paste separately)
                </label>
                <textarea
                  rows={2}
                  value={pairA}
                  onChange={(e) => setPairA(e.target.value)}
                  placeholder="Paste answer or explanation..."
                  className="w-full rounded-xl border border-[#19B8A6]/35 bg-white dark:bg-[#0B0F21] p-2.5 text-xs sm:text-sm"
                />
              </div>
            </div>
          </div>

          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Or paste notes / describe a topic directly (e.g., Photosynthesis, Mughal Empire, Human Heart)..."
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3.5 text-sm"
          />

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              How many main branches do you want to create?
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {COUNT_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setBranchCount(n)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer tabular-nums ${
                    branchCount === n
                      ? 'bg-[#19B8A6] text-white border-[#19B8A6]'
                      : 'border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] text-slate-700 dark:text-slate-200 hover:border-[#19B8A6]/50'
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
                  max={25}
                  value={branchCount}
                  onChange={(e) => setBranchCount(Math.max(1, Math.min(25, Math.round(Number(e.target.value) || 1))))}
                  className="w-20 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-1.5 text-xs font-bold text-[#10152B] dark:text-white tabular-nums"
                  aria-label="Custom number of mind map branches"
                />
                <span className="text-[11px] text-slate-400">(1–25)</span>
              </div>
            </div>
          </div>
          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-bold text-white bg-gradient-to-r from-[#19B8A6] to-[#10B981] hover:opacity-95 disabled:opacity-50 cursor-pointer shadow-sm"
            >
              <GitBranch className="w-4 h-4" /> Generate Mind Map
            </button>
            {loading && <StudyverseSpinner size="sm" label="Building concept map..." />}
          </div>
        </form>
      </div>

      {mindMap && (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-[#10152B] dark:text-white">{mindMap.title}</h3>
            <SaveToNotebookButton
              draft={{
                title: `Mind Map: ${mindMap.title}`,
                content: mindMap.summary || content.slice(0, 4000),
                saveAs: 'both',
                sourceType: 'note',
                artifactKind: 'mind_map',
                mindMap,
                featureLabel: 'Mind Map Generator',
              }}
            />
          </div>
          <MindMapView
            data={mindMap}
            onAskConcept={() => setRoute('ai-tutor')}
          />
        </div>
      )}
    </div>
  );
};

/* =========================================================================
 * 4. TEXT-TO-SPEECH READER
 * ========================================================================= */
export const TextToSpeechPage: React.FC = () => {
  const { language, setLanguage, notes } = useApp();
  const [text, setText] = useState('');
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    return () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, []);

  const detected = useMemo(() => (text.trim() ? detectLanguage(text) : null), [text]);

  const handleSpeak = () => {
    if (!('speechSynthesis' in window)) {
      setError('Text-to-Speech is not supported in this browser.');
      return;
    }
    if (!text.trim()) return;
    setError('');
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/[*#`_]/g, ''));
    const activeCode = language === 'auto' ? detected?.code || 'en' : language;
    utter.lang = getSpeechLocale(activeCode);
    utter.rate = rate;
    utter.pitch = pitch;
    utter.onstart = () => {
      setSpeaking(true);
      setPaused(false);
    };
    utter.onend = () => {
      setSpeaking(false);
      setPaused(false);
    };
    utter.onerror = () => {
      setSpeaking(false);
      setPaused(false);
    };
    window.speechSynthesis.speak(utter);
  };

  const togglePause = () => {
    if (!('speechSynthesis' in window)) return;
    if (paused) {
      window.speechSynthesis.resume();
      setPaused(false);
    } else {
      window.speechSynthesis.pause();
      setPaused(true);
    }
  };

  const handleStop = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeaking(false);
    setPaused(false);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="sv-squircle-icon w-11 h-11 bg-gradient-to-br from-[#FF914D] to-[#E83E8C] text-white flex items-center justify-center shadow-md">
              <Volume2 className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">Text-to-Speech Reader</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Paste text or pick a saved note and listen aloud in your selected language.
              </p>
            </div>
          </div>

          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as LanguageCode)}
            className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs font-bold cursor-pointer"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>{opt.label}</option>
            ))}
          </select>
        </div>

        {notes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {notes.slice(0, 4).map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setText(n.content)}
                className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#7047EB] cursor-pointer truncate max-w-[180px]"
              >
                Note: {n.title}
              </button>
            ))}
          </div>
        )}

        <textarea
          rows={7}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste notes or answers here for Read Aloud..."
          className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-4 text-sm leading-relaxed"
        />

        <div className="grid sm:grid-cols-2 gap-4">
          <label className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <div className="flex justify-between">
              <span>Speed</span>
              <span className="tabular-nums font-bold">{rate.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.8}
              step={0.1}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              className="w-full accent-[#7047EB]"
            />
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <div className="flex justify-between">
              <span>Pitch</span>
              <span className="tabular-nums font-bold">{pitch.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={0.7}
              max={1.4}
              step={0.1}
              value={pitch}
              onChange={(e) => setPitch(Number(e.target.value))}
              className="w-full accent-[#E83E8C]"
            />
          </label>
        </div>

        {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={!text.trim()}
            onClick={handleSpeak}
            className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white sv-gradient-bg disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <Play className="w-4 h-4" /> Read Aloud
          </button>
          {speaking && (
            <>
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-4 py-2.5 text-sm font-bold cursor-pointer"
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                {paused ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 dark:bg-rose-900/25 text-rose-600 dark:text-rose-300 px-4 py-2.5 text-sm font-bold cursor-pointer"
              >
                <Square className="w-4 h-4" /> Stop
              </button>
            </>
          )}
          {text.trim() && (
            <SaveToNotebookButton
              draft={{
                title: text.trim().split('\n')[0].slice(0, 60) || 'Audio Reading Notes',
                content: text.trim(),
                saveAs: 'both',
                sourceType: 'note',
                artifactKind: 'note',
                featureLabel: 'Text-to-Speech',
              }}
            />
          )}
          {detected && language === 'auto' && (
            <span className="text-xs font-semibold text-[#7047EB] dark:text-[#C4B5FD]">
              Voice auto-set: {detected.label}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

/* =========================================================================
 * 5. GAMIFICATION (Real XP, Levels, Badges & Daily Quests)
 * ========================================================================= */
export const GamificationPage: React.FC = () => {
  const { profile, quizResults, flashcards, tasks, notes, setRoute, recordStudyActivity } = useApp();

  // Interactive Text Q&A Study Game (separate Question paste & Answer paste)
  const [gameQ, setGameQ] = useState('');
  const [gameA, setGameA] = useState('');
  const [gamePairs, setGamePairs] = useState<Array<{ question: string; answer: string }>>([]);
  const [gameActive, setGameActive] = useState(false);
  const [gameIndex, setGameIndex] = useState(0);
  const [gameGuess, setGameGuess] = useState('');
  const [gameRevealed, setGameRevealed] = useState(false);
  const [gameScore, setGameScore] = useState(0);
  const [gameDone, setGameDone] = useState(false);

  const addGamePair = () => {
    if (!gameQ.trim() || !gameA.trim() || gamePairs.length >= 25) return;
    setGamePairs((prev) => [...prev, { question: gameQ.trim(), answer: gameA.trim() }]);
    setGameQ('');
    setGameA('');
  };

  const startGame = () => {
    const next =
      gameQ.trim() && gameA.trim() && gamePairs.length < 25
        ? [...gamePairs, { question: gameQ.trim(), answer: gameA.trim() }]
        : gamePairs;
    if (!next.length) return;
    setGamePairs(next.slice(0, 25));
    setGameQ('');
    setGameA('');
    setGameIndex(0);
    setGameGuess('');
    setGameRevealed(false);
    setGameScore(0);
    setGameDone(false);
    setGameActive(true);
  };

  const markRound = (gotIt: boolean) => {
    if (gotIt) {
      setGameScore((s) => s + 1);
      void recordStudyActivity(2, 0);
    }
    if (gameIndex + 1 >= gamePairs.length) {
      setGameDone(true);
    } else {
      setGameIndex((i) => i + 1);
      setGameGuess('');
      setGameRevealed(false);
    }
  };

  const xp = useMemo(() => {
    const lessonXp = (profile?.lessonsCompleted || 0) * 40;
    const quizXp = quizResults.length * 50 + (profile?.totalCorrect || 0) * 10;
    const cardXp = flashcards.length * 15 + flashcards.filter((c) => c.mastered).length * 25;
    const taskXp = tasks.filter((t) => t.completed).length * 20;
    const noteXp = notes.length * 15;
    const streakXp = (profile?.streakDays || 0) * 30;
    return lessonXp + quizXp + cardXp + taskXp + noteXp + streakXp;
  }, [profile, quizResults, flashcards, tasks, notes]);

  const level = Math.floor(xp / 250) + 1;
  const levelProgress = Math.round(((xp % 250) / 250) * 100);
  const rankTitle =
    level >= 15 ? 'Universe Scholar' :
    level >= 10 ? 'Master Learner' :
    level >= 6 ? 'Dedicated Explorer' :
    level >= 3 ? 'Rising Star' :
    'Fresh Starter';

  const accuracy = profile?.totalAttempted ? Math.round((profile.totalCorrect / profile.totalAttempted) * 100) : 0;

  const quests = [
    { label: 'Complete 1 quiz or mock exam', done: quizResults.length >= 1, reward: '+50 XP', target: 'notes-to-quiz' as const },
    { label: 'Create or review 3 flashcards', done: flashcards.length >= 3, reward: '+45 XP', target: 'flashcards' as const },
    { label: 'Finish 2 planner tasks', done: tasks.filter((t) => t.completed).length >= 2, reward: '+40 XP', target: 'study-planner' as const },
    { label: 'Save 2 study notes offline', done: notes.length >= 2, reward: '+30 XP', target: 'notes-generator' as const },
  ];

  const badges = [
    { title: 'First Ignition', desc: 'Earn your first 50 XP', earned: xp >= 50, icon: Zap },
    { title: 'Quiz Ace', desc: 'Score 80%+ overall accuracy (5+ answers)', earned: (profile?.totalAttempted || 0) >= 5 && accuracy >= 80, icon: Target },
    { title: 'On Fire', desc: 'Build a 3-day study streak', earned: (profile?.longestStreak || 0) >= 3, icon: Flame },
    { title: 'Memory Builder', desc: 'Master 3 flashcards', earned: flashcards.filter((c) => c.mastered).length >= 3, icon: Award },
    { title: 'Consistent Scholar', desc: 'Reach Level 5', earned: level >= 5, icon: Trophy },
    { title: 'Note Collector', desc: 'Save 5 offline notes', earned: notes.length >= 5, icon: NotebookPen },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-gradient-to-br from-[#10152B] via-[#1B224B] to-[#3B1E6E] text-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-lg">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF914D]">
            <Trophy className="w-4 h-4" /> Level {level} · {rankTitle}
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold tabular-nums">{xp.toLocaleString()} XP</h2>
          <p className="text-xs sm:text-sm text-slate-300">
            {250 - (xp % 250)} XP more to reach Level {level + 1}
          </p>
          <div className="w-full max-w-sm h-2.5 rounded-full bg-white/15 overflow-hidden pt-0">
            <div className="h-full sv-gradient-bg transition-all duration-500" style={{ width: `${levelProgress}%` }} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center shrink-0">
          <div className="rounded-2xl bg-white/10 px-4 py-3">
            <div className="text-xl font-extrabold tabular-nums text-[#FF914D]">{profile?.streakDays || 0}</div>
            <div className="text-[11px] text-slate-300">Streak</div>
          </div>
          <div className="rounded-2xl bg-white/10 px-4 py-3">
            <div className="text-xl font-extrabold tabular-nums text-[#19B8A6]">{accuracy}%</div>
            <div className="text-[11px] text-slate-300">Accuracy</div>
          </div>
          <div className="rounded-2xl bg-white/10 px-4 py-3">
            <div className="text-xl font-extrabold tabular-nums text-[#F9A8D4]">{badges.filter((b) => b.earned).length}/{badges.length}</div>
            <div className="text-[11px] text-slate-300">Badges</div>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-3">
          <h3 className="text-base font-extrabold text-[#10152B] dark:text-white">Study Quests</h3>
          {quests.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => setRoute(q.target)}
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3.5 flex items-center justify-between gap-3 text-left hover:border-[#7047EB]/60 transition cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${q.done ? 'bg-emerald-500 text-white' : 'border-2 border-slate-300 dark:border-slate-600'}`}>
                  {q.done && <Check className="w-3.5 h-3.5" />}
                </span>
                <span className={`text-sm font-semibold truncate ${q.done ? 'line-through text-slate-400' : 'text-[#10152B] dark:text-white'}`}>
                  {q.label}
                </span>
              </div>
              <span className="text-xs font-extrabold text-[#FF914D] whitespace-nowrap">{q.reward}</span>
            </button>
          ))}
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-3">
          <h3 className="text-base font-extrabold text-[#10152B] dark:text-white">Achievement Badges</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            {badges.map((b) => (
              <div
                key={b.title}
                className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                  b.earned
                    ? 'border-[#7047EB]/50 bg-[#7047EB]/6 dark:bg-[#7047EB]/18'
                    : 'border-[#E4E7F5] dark:border-[#222B52] opacity-60'
                }`}
              >
                <b.icon className={`w-5 h-5 shrink-0 mt-0.5 ${b.earned ? 'text-[#FF914D]' : 'text-slate-400'}`} />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#10152B] dark:text-white">{b.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{b.desc}</div>
                  <div className="text-[10px] font-bold text-[#19B8A6] mt-1">{b.earned ? 'Unlocked' : 'Locked'}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Q&A Study Game (Separate Question & Answer Paste) */}
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="sv-squircle-icon w-9 h-9 bg-gradient-to-br from-[#FF914D] to-[#E83E8C] text-white flex items-center justify-center shadow-xs">
              <Gamepad2 className="w-4.5 h-4.5" />
            </span>
            <div>
              <h3 className="text-base font-extrabold text-[#10152B] dark:text-white">Quick Q&amp;A Study Game</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Paste your Question and Answer separately, then play a quick recall challenge.
              </p>
            </div>
          </div>
          {gameActive && (
            <button
              type="button"
              onClick={() => {
                setGameActive(false);
                setGameDone(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Edit Q&amp;A
            </button>
          )}
        </div>

        {!gameActive ? (
          <div className="space-y-4">
            <div className="grid md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#7047EB] dark:text-[#C4B5FD]">
                  Question (Paste separately)
                </label>
                <textarea
                  rows={2}
                  value={gameQ}
                  onChange={(e) => setGameQ(e.target.value)}
                  placeholder="Paste or type a question..."
                  className="w-full rounded-xl border border-[#7047EB]/35 bg-[#F5F6FC] dark:bg-[#0B0F21] p-2.5 text-sm text-[#10152B] dark:text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#0F9486] dark:text-[#5EEAD4]">
                  Answer (Paste separately)
                </label>
                <textarea
                  rows={2}
                  value={gameA}
                  onChange={(e) => setGameA(e.target.value)}
                  placeholder="Paste or type the matching answer..."
                  className="w-full rounded-xl border border-[#19B8A6]/35 bg-[#F5F6FC] dark:bg-[#0B0F21] p-2.5 text-sm text-[#10152B] dark:text-white"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={addGamePair}
                disabled={!gameQ.trim() || !gameA.trim() || gamePairs.length >= 25}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#7047EB]/40 px-4 py-2 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] disabled:opacity-45 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Pair ({gamePairs.length}/25)
              </button>
              <button
                type="button"
                onClick={startGame}
                disabled={!gamePairs.length && (!gameQ.trim() || !gameA.trim())}
                className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white sv-gradient-bg disabled:opacity-45 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" /> Start Game ({Math.min(25, gamePairs.length + (gameQ.trim() && gameA.trim() && gamePairs.length < 25 ? 1 : 0))})
              </button>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Up to 25 pairs · Text-only · 0 credits</span>
            </div>
            {gamePairs.length > 0 && (
              <ul className="divide-y divide-[#E4E7F5] dark:divide-[#222B52] rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F8F9FD] dark:bg-[#0B0F21] max-h-48 overflow-y-auto">
                {gamePairs.map((p, idx) => (
                  <li key={idx} className="px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-[#7047EB] dark:text-[#C4B5FD]">Q{idx + 1}:</span>{' '}
                      <span className="font-semibold text-[#10152B] dark:text-white">{p.question}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setGamePairs((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                      aria-label="Remove game question"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : gameDone ? (
          <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-6 text-center space-y-3">
            <div className="text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">
              Score: {gameScore} / {gamePairs.length}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {gameScore === gamePairs.length ? 'Perfect round! Great memory.' : 'Nice try! Replay to master every pair.'}
            </p>
            <button
              type="button"
              onClick={startGame}
              className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white sv-gradient-bg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Play Again
            </button>
          </div>
        ) : (
          <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-5 space-y-4">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-[#7047EB] dark:text-[#C4B5FD]">
                Round {gameIndex + 1} of {gamePairs.length}
              </span>
              <span className="text-[#0F9486] dark:text-[#5EEAD4] tabular-nums">Score: {gameScore}</span>
            </div>
            <div className="text-base font-extrabold text-[#10152B] dark:text-white">
              {gamePairs[gameIndex]?.question}
            </div>
            <textarea
              rows={2}
              value={gameGuess}
              onChange={(e) => setGameGuess(e.target.value)}
              placeholder="Type your guess before revealing the answer..."
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] p-3 text-sm text-[#10152B] dark:text-white"
            />
            {!gameRevealed ? (
              <button
                type="button"
                onClick={() => setGameRevealed(true)}
                className="rounded-xl px-5 py-2 text-xs font-bold text-white sv-gradient-bg cursor-pointer"
              >
                Reveal Answer
              </button>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl bg-white dark:bg-[#131936] border border-[#19B8A6]/35 p-3.5 text-sm">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-[#0F9486] dark:text-[#5EEAD4] mb-1">
                    Correct Answer
                  </div>
                  <p className="text-[#10152B] dark:text-white whitespace-pre-wrap">{gamePairs[gameIndex]?.answer}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => markRound(true)}
                    className="rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    I Got It (+1)
                  </button>
                  <button
                    type="button"
                    onClick={() => markRound(false)}
                    className="rounded-xl border border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-300 px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    Need Practice
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
