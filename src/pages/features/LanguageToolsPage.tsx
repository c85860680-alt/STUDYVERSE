import React, { useMemo, useState } from 'react';
import { BookmarkPlus, Languages, Mic, MicOff, Sparkles, Volume2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ENGLISH_PROMPTS } from '../../data/catalog';
import { apiPost } from '../../lib/api';
import {
  detectLanguage,
  getSpeechLocale,
  LANGUAGE_OPTIONS,
} from '../../lib/multilingual';
import { StudyverseSpinner } from '../../components/Brand';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import { StudyFileUploadButton } from '../../components/FileUploadButton';
import { ImageToTextBar } from '../../components/ImageToTextBar';
import type { LanguageCode } from '../../types/studyverse';

interface CoachFeedback {
  reply: string;
  grammarFeedback: string;
  correctedSentence: string;
  pronunciationTips: string[];
  vocabularyUpgrade: string[];
  fluencyScore: number;
}

const TARGET_LANGUAGES = LANGUAGE_OPTIONS.filter((l) => l.code !== 'auto');

export const LanguageToolsPage: React.FC<{ mode: 'multilingual' | 'english' }> = ({ mode }) => {
  const { language, setLanguage, profile, saveNote, recordStudyActivity } = useApp();

  // Translator state
  const [sourceText, setSourceText] = useState('');
  const [targetLang, setTargetLang] = useState<LanguageCode>('hinglish');
  const [translated, setTranslated] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  // English speaking state
  const [selectedPrompt, setSelectedPrompt] = useState(ENGLISH_PROMPTS[0]);
  const [userText, setUserText] = useState('');
  const [listening, setListening] = useState(false);
  const [coachResult, setCoachResult] = useState<CoachFeedback | null>(null);

  const detected = useMemo(
    () => (sourceText.trim().length >= 3 ? detectLanguage(sourceText) : null),
    [sourceText]
  );

  const handleTranslate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceText.trim()) return;
    setLoading(true);
    setError('');
    setTranslated('');
    try {
      const data = await apiPost<{ translated: string }>('/api/ai/translate', {
        text: sourceText,
        targetLanguage: targetLang,
      });
      setTranslated(data.translated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setLoading(false);
    }
  };

  const speak = (text: string, langCode: string = 'en') => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = langCode.includes('-') ? langCode : getSpeechLocale(langCode);
    window.speechSynthesis.speak(u);
  };

  const toggleMic = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setError('Speech recognition requires Chrome or Edge. You can also type your spoken response below.');
      return;
    }
    setError('');
    const recog = new SR();
    recog.lang = 'en-US';
    recog.onresult = (ev) => {
      const transcript = ev.results[0]?.[0]?.transcript || '';
      if (transcript) setUserText((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recog.onerror = () => setListening(false);
    recog.onend = () => setListening(false);
    setListening(true);
    recog.start();
  };

  const handleCoach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userText.trim()) return;
    setLoading(true);
    setError('');
    setCoachResult(null);
    try {
      const data = await apiPost<CoachFeedback>('/api/ai/english-coach', {
        mode: selectedPrompt.mode,
        prompt: selectedPrompt.prompt,
        userText,
        gradeLevel: profile?.gradeLevel || 10,
      });
      setCoachResult(data);
      void recordStudyActivity(5, 1);
      speak(data.reply, 'en-US');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyze response.');
    } finally {
      setLoading(false);
    }
  };

  if (mode === 'english') {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
          <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">English Speaking Practice</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Choose a challenge, speak or type your answer, and receive grammar, vocabulary, and pronunciation tips.
          </p>

          <div className="mt-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {ENGLISH_PROMPTS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedPrompt(p);
                  setCoachResult(null);
                }}
                className={`text-left rounded-xl border p-4 transition cursor-pointer ${
                  selectedPrompt.id === p.id
                    ? 'border-[#E83E8C] bg-[#E83E8C]/8 dark:bg-[#E83E8C]/15'
                    : 'border-[#E4E7F5] dark:border-[#222B52] hover:border-[#7047EB]/50'
                }`}
              >
                <div className="text-[11px] font-semibold text-[#E83E8C] capitalize">{p.mode}</div>
                <div className="mt-1 text-sm font-bold text-[#10152B] dark:text-white">{p.title}</div>
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => void handleCoach(e)}
          className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Speaking Prompt</p>
              <p className="mt-1 text-base font-bold text-[#10152B] dark:text-white">{selectedPrompt.prompt}</p>
            </div>
            <button
              type="button"
              onClick={() => speak(selectedPrompt.prompt, 'en-US')}
              className="p-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] text-[#7047EB] dark:text-[#A78BFA] cursor-pointer shrink-0"
              aria-label="Read prompt aloud"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>

          <ImageToTextBar
            compact
            currentText={userText}
            buttonLabel="Upload Image (Auto OCR)"
            onExtractedText={(text) => {
              setError('');
              setUserText(text.slice(0, 4000));
            }}
            onClearText={() => setUserText('')}
            onError={(msg) => setError(msg)}
          />
          <textarea
            rows={4}
            value={userText}
            onChange={(e) => setUserText(e.target.value)}
            placeholder="Tap Speak to dictate, upload a photo above, or type your response in English..."
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3.5 text-sm text-[#10152B] dark:text-white"
            required
          />

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={toggleMic}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer ${
                listening ? 'bg-rose-600 text-white' : 'border border-[#E4E7F5] dark:border-[#222B52] text-[#10152B] dark:text-white'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {listening ? 'Listening...' : 'Speak Answer'}
            </button>
            <StudyFileUploadButton
              language="en"
              label="Upload Audio / Text"
              onExtracted={(res) => {
                setError('');
                setUserText(res.content.slice(0, 4000));
              }}
              onError={(msg) => setError(msg)}
            />
            <button
              type="submit"
              disabled={loading || !userText.trim()}
              className="rounded-xl px-6 py-2.5 text-sm font-semibold text-white sv-gradient-bg disabled:opacity-50 cursor-pointer"
            >
              Get Feedback
            </button>
            {loading && <StudyverseSpinner size="sm" label="Analyzing fluency..." />}
          </div>
        </form>

        {coachResult && (
          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-[#10152B] dark:text-white">Coach Feedback</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-mono font-bold tabular-nums text-[#19B8A6]">
                    Fluency: {coachResult.fluencyScore}/100
                  </span>
                  <SaveToNotebookButton
                    compact
                    draft={{
                      title: `English Speaking: ${selectedPrompt.title}`,
                      content: `Prompt: ${selectedPrompt.prompt}\n\nYour Answer: ${userText}\n\nFluency: ${coachResult.fluencyScore}/100\nImproved Version: ${coachResult.correctedSentence}\n\nGrammar Notes: ${coachResult.grammarFeedback}\n\nTips:\n- ${coachResult.pronunciationTips.join('\n- ')}`,
                      saveAs: 'both',
                      sourceType: 'note',
                      artifactKind: 'note',
                      featureLabel: 'English Speaking',
                    }}
                  />
                </div>
            </div>

            <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] p-4 flex items-start justify-between gap-3">
              <p className="text-sm text-[#10152B] dark:text-white">{coachResult.reply}</p>
              <button
                type="button"
                onClick={() => speak(coachResult.reply, 'en-US')}
                className="p-2 text-[#7047EB] cursor-pointer shrink-0"
                aria-label="Play reply"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>

            <div className="grid md:grid-cols-2 gap-4 text-sm">
              <div>
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Grammar Notes</h4>
                <p className="mt-1 text-slate-700 dark:text-slate-200">{coachResult.grammarFeedback}</p>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">More Natural Version</h4>
                <p className="mt-1 font-medium text-emerald-700 dark:text-emerald-300">{coachResult.correctedSentence}</p>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Pronunciation Tips</h4>
                <ul className="mt-1 list-disc pl-5 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  {coachResult.pronunciationTips.map((tip, i) => (
                    <li key={i}>{tip}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Vocabulary Upgrades</h4>
                <ul className="mt-1 list-disc pl-5 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  {coachResult.vocabularyUpgrade.map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">Multilingual AI Support</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Choose Auto-Detect or any language below — STUDYVERSE understands native scripts and Romanized input like Hinglish and Roman Kannada.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {LANGUAGE_OPTIONS.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => setLanguage(l.code)}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                language === l.code
                  ? 'border-[#7047EB] bg-[#7047EB]/10 text-[#10152B] dark:text-white ring-1 ring-[#7047EB]/30'
                  : 'border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300 hover:border-[#7047EB]/50'
              }`}
            >
              <div className="text-sm font-extrabold truncate">{l.nativeLabel}</div>
              <div className="text-[11px] mt-0.5 opacity-80 truncate">
                {l.label} {language === l.code ? '· Active' : ''}
              </div>
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={(e) => void handleTranslate(e)}
        className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-[#10152B] dark:text-white flex items-center gap-2">
            <Languages className="w-4 h-4 text-[#FF914D]" />
            Translate & Convert Script
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <StudyFileUploadButton
              compact
              language={language}
              label="Upload File"
              onExtracted={(res) => {
                setError('');
                setSourceText(res.content.slice(0, 6000));
              }}
              onError={(msg) => setError(msg)}
            />
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value as LanguageCode)}
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs font-semibold text-[#10152B] dark:text-white cursor-pointer"
            >
              {TARGET_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  To {l.label} ({l.nativeLabel})
                </option>
              ))}
            </select>
          </div>
        </div>

        <ImageToTextBar
          currentText={sourceText}
          buttonLabel="Upload Image (Auto OCR)"
          onExtractedText={(text) => {
            setError('');
            setSourceText(text.slice(0, 6000));
          }}
          onClearText={() => setSourceText('')}
          onError={(msg) => setError(msg)}
        />
        <textarea
          rows={4}
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          placeholder='Paste text in any script, drop a photo above to auto-fill, or type Hinglish/Romanized text...'
          className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3.5 text-sm text-[#10152B] dark:text-white"
          required
        />

        {detected && (
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#19B8A6]" />
            Auto-detected input: <strong className="text-[#19B8A6]">{detected.label}</strong>
            {detected.isRomanized ? ' (Romanized)' : ''}
          </div>
        )}

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl px-6 py-2.5 text-sm font-semibold text-white sv-gradient-bg disabled:opacity-50 cursor-pointer"
          >
            Translate
          </button>
          {loading && <StudyverseSpinner size="sm" label="Translating..." />}
        </div>

        {translated && (
          <div className="mt-4 rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52] p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Translation</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => speak(translated, targetLang)}
                  className="text-xs font-semibold text-[#7047EB] dark:text-[#A78BFA] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Listen
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await saveNote({ title: 'Translated Note', subject: 'Languages', source: 'translated', content: translated });
                    setSavedNotice('Saved offline!');
                    setTimeout(() => setSavedNotice(''), 2000);
                  }}
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" /> Save Offline
                </button>
                <SaveToNotebookButton
                  compact
                  draft={{
                    title: `Translation (${targetLang.toUpperCase()})`,
                    content: `${translated}\n\n---\nOriginal:\n${sourceText}`,
                    saveAs: 'both',
                    sourceType: 'note',
                    artifactKind: 'note',
                    featureLabel: 'Multilingual Support',
                  }}
                />
              </div>
            </div>
            <p className="text-sm leading-relaxed text-[#10152B] dark:text-white whitespace-pre-wrap">{translated}</p>
            {savedNotice && <p className="mt-2 text-xs text-emerald-600">{savedNotice}</p>}
          </div>
        )}
      </form>
    </div>
  );
};
