import React from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  FileQuestion,
  FileText,
  GitBranch,
  Globe,
  Headphones,
  HelpCircle,
  Layers,
  Link2,
  Moon,
  NotebookPen,
  ShieldCheck,
  Sparkles,
  Sun,
  Table2,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { StudyverseLogo } from '../components/Brand';

const HERO_IMG = '/src/assets/images/hero_studyverse_preview_1798267280303.jpg';

const NOTEBOOK_FEATURES = [
  { label: 'PDF, Text & Docs', desc: 'Upload PDFs, TXT, MD & CSV', icon: Upload, grad: 'from-[#3978F6] to-[#19B8A6]' },
  { label: 'Website URLs', desc: 'Import live webpages', icon: Link2, grad: 'from-[#7047EB] to-[#3978F6]' },
  { label: 'Discover Web', desc: 'Search & import sources', icon: Globe, grad: 'from-[#19B8A6] to-[#10B981]' },
  { label: 'Audio Transcribe', desc: 'Turn recordings into text', icon: Headphones, grad: 'from-[#E83E8C] to-[#7047EB]' },
  { label: 'Grounded Chat', desc: 'Inline [1] [2] citations', icon: Sparkles, grad: 'from-[#7047EB] to-[#E83E8C]' },
  { label: 'Audio Overview', desc: '2-host Deep Dive podcast', icon: Headphones, grad: 'from-[#E83E8C] to-[#FF914D]' },
  { label: 'Study Guide', desc: 'Glossary, quiz & prompts', icon: BookOpen, grad: 'from-[#3978F6] to-[#7047EB]' },
  { label: 'Briefing Doc', desc: 'Executive takeaways', icon: FileText, grad: 'from-[#19B8A6] to-[#3978F6]' },
  { label: 'FAQ Generator', desc: 'Source-grounded Q&A', icon: HelpCircle, grad: 'from-[#FF914D] to-[#E83E8C]' },
  { label: 'Timeline', desc: 'Chronological milestones', icon: Clock, grad: 'from-[#FF914D] to-[#F59E0B]' },
  { label: 'Mind Map', desc: 'Interactive node tree', icon: GitBranch, grad: 'from-[#19B8A6] to-[#10B981]' },
  { label: 'Data Table', desc: 'Structured comparisons', icon: Table2, grad: 'from-[#6366F1] to-[#7047EB]' },
  { label: 'Flashcards', desc: '3D flip revision decks', icon: Layers, grad: 'from-[#EC4899] to-[#E83E8C]' },
  { label: 'Quiz Builder', desc: 'Graded practice tests', icon: FileQuestion, grad: 'from-[#0EA5E9] to-[#3978F6]' },
  { label: 'Studio Notes', desc: 'Save & convert to source', icon: NotebookPen, grad: 'from-[#FF914D] to-[#F43F5E]' },
  { label: 'Verified Sync', desc: 'Guest local or Cloud sync', icon: ShieldCheck, grad: 'from-[#7047EB] to-[#19B8A6]' },
];

export const LandingPage: React.FC = () => {
  const { setRoute, theme, toggleTheme, continueAsGuest, profile } = useApp();
  const [guestError, setGuestError] = React.useState('');

  const handleGuestStart = () => {
    setGuestError('');
    void continueAsGuest('Guest Learner', 10, 'student', 'dashboard').catch((err) => {
      setGuestError(err instanceof Error ? err.message : 'Guest account slot is unavailable right now.');
    });
  };

  return (
    <div id="home" className="min-h-screen bg-[#F5F6FC] dark:bg-[#0B0F21] text-[#10152B] dark:text-[#F5F6FC]">
      <div className="sv-top-stripe h-1 w-full sticky top-0 z-50" />
      {guestError && (
        <div className="bg-rose-600 text-white text-xs font-semibold px-4 py-2.5 text-center flex items-center justify-center gap-3">
          <span>{guestError}</span>
          <button
            type="button"
            onClick={() => setRoute('auth')}
            className="underline font-extrabold cursor-pointer"
          >
            Sign In Instead
          </button>
          <button
            type="button"
            onClick={() => setGuestError('')}
            className="opacity-80 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
      <header className="sticky top-1 z-40 h-18 bg-white/92 dark:bg-[#0B0F21]/92 backdrop-blur-md border-b border-[#E4E7F5] dark:border-[#222B52]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <a href="#home" className="whitespace-nowrap shrink-0">
            <StudyverseLogo iconSize={32} />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#home" className="hover:text-[#7047EB] dark:hover:text-[#C4B5FD] transition">Home</a>
            <a href="#features" className="hover:text-[#E83E8C] dark:hover:text-[#F9A8D4] transition">Features</a>
            <a href="#workflow" className="hover:text-[#19B8A6] dark:hover:text-[#5EEAD4] transition">How It Works</a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#7047EB]" />}
            </button>
            <button
              onClick={handleGuestStart}
              className="hidden sm:inline-flex items-center rounded-xl px-3.5 py-2 text-sm font-bold text-white sv-guest-btn hover:opacity-95 transition cursor-pointer shadow-sm whitespace-nowrap"
            >
              Continue as Guest
            </button>
            <button
              onClick={() => setRoute(profile ? 'dashboard' : 'auth')}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold text-white sv-gradient-bg hover:opacity-95 transition cursor-pointer shadow-sm whitespace-nowrap"
            >
              {profile ? 'Open Notebooks' : 'Sign In'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="sv-hero-gradient border-b border-[#E4E7F5] dark:border-[#222B52]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-22 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-sm font-bold text-[#7047EB] dark:text-[#C4B5FD]">
              Source-Grounded AI Research &amp; Study Notebook
            </p>
            <h1 className="text-[clamp(2.25rem,4.5vw,3.75rem)] font-extrabold leading-[1.08] tracking-tight text-[#10152B] dark:text-white">
              Understand anything with <span className="sv-gradient-text">your own sources.</span>
            </h1>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              Upload PDFs, websites, audio recordings, images, or notes — chat strictly grounded in your material with clickable citations, listen to a 2-host Audio Overview podcast, explore Mind Maps, and generate Study Guides, Flashcards, and Quizzes instantly.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                onClick={() => setRoute(profile ? 'dashboard' : 'auth')}
                className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white sv-gradient-bg hover:opacity-95 shadow-md cursor-pointer"
              >
                Open STUDYVERSE Notebook
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={handleGuestStart}
                className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white sv-guest-btn hover:opacity-95 shadow-md cursor-pointer"
              >
                Continue as Guest
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative rounded-3xl overflow-hidden bg-[#10152B] border border-[#222B52] shadow-2xl min-h-[290px]">
              <img
                src={HERO_IMG}
                alt="STUDYVERSE glowing AI research notebook illustration"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F21]/90 via-[#0B0F21]/20 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-300">3-Pane Research Workspace</p>
                  <p className="mt-1 text-lg font-bold text-white">Sources · Grounded Chat · Studio</p>
                </div>
                <div className="rounded-xl bg-white/15 backdrop-blur-md border border-white/20 px-4 py-2 text-white text-xs font-bold">
                  Audio Overview · Mind Maps
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Step Workflow */}
      <section id="workflow" className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="grid md:grid-cols-3 gap-6">
          {[
            { num: '01', title: 'Add Your Sources', desc: 'Upload PDFs, images, audio clips, paste notes, import URLs, or discover web links via Google Search.', color: 'text-[#7047EB]' },
            { num: '02', title: 'Ask Grounded Questions', desc: 'Chat strictly against your checked sources with clickable [1], [2] inline quotes and save insights straight to notes.', color: 'text-[#E83E8C]' },
            { num: '03', title: 'Generate Studio Outputs', desc: 'Create a 2-host Audio Overview podcast, interactive Mind Map, Study Guide, Briefing Doc, FAQ, Timeline, Data Table, Flashcards, or Quiz.', color: 'text-[#19B8A6]' },
          ].map((step) => (
            <div key={step.num} className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 shadow-sm">
              <div className={`text-xs font-mono font-bold ${step.color}`}>{step.num}</div>
              <h3 className="mt-2 text-lg font-extrabold text-[#10152B] dark:text-white">{step.title}</h3>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* All Notebook Features in Colorful Squircle Grid */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 pb-20">
        <div className="rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 sm:p-8 shadow-sm relative overflow-hidden">
          <div className="sv-top-stripe h-1 w-full absolute top-0 left-0 right-0" />
          <div className="mb-7">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#10152B] dark:text-white">
              Every Notebook Feature, Ready to Launch
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              Tap any squircle feature tile to jump straight into your notebook workspace.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 sm:gap-4">
            {NOTEBOOK_FEATURES.map((feat) => (
              <button
                key={feat.label}
                type="button"
                onClick={handleGuestStart}
                className="group aspect-square w-full rounded-2xl p-4 flex flex-col items-center justify-center gap-3 text-center border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC]/70 dark:bg-[#0B0F21]/75 hover:border-[#7047EB]/55 hover:bg-white dark:hover:bg-[#172042] hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer"
                title={feat.desc}
              >
                <span className={`sv-squircle-icon w-14 h-14 bg-gradient-to-br ${feat.grad} text-white flex items-center justify-center shadow-lg shrink-0`}>
                  <feat.icon className="w-6 h-6" />
                </span>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-[#10152B] dark:text-white leading-tight group-hover:text-[#7047EB] dark:group-hover:text-[#C4B5FD]">
                    {feat.label}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                    {feat.desc}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#0B0F21] py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <StudyverseLogo iconSize={26} showTagline />
          <p className="text-xs text-slate-400">© {new Date().getFullYear()} STUDYVERSE Notebook</p>
        </div>
      </footer>
    </div>
  );
};
