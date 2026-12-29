import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Bot,
  Coins,
  Flame,
  MessagesSquare,
  Search,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CORE_26_FEATURE_IDS, EXTRA_TOOL_IDS, FEATURES, NAV_SECTIONS } from '../data/catalog';
import { FeatureIcon } from '../components/FeatureIcon';
import { FEATURE_SQUIRCLE_GRADIENTS } from '../components/FeatureSquircleDock';
import type { FeatureId, FeatureMeta } from '../types/studyverse';
import homeUniverseBanner from '../assets/images/home_universe_banner_1798544909424.jpg';

const SPOTLIGHT_CARDS: {
  id: FeatureId;
  badge: string;
  title: string;
  subtitle: string;
  gradient: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'group-chat',
    badge: 'Collaboration',
    title: 'Group Chat',
    subtitle: 'Username search, 2–12 member groups & real-time private DMs.',
    gradient: 'from-[#19B8A6] via-[#0EA5E9] to-[#3978F6]',
    icon: MessagesSquare,
  },
  {
    id: 'ai-chatbot',
    badge: 'AI Assistant',
    title: 'AI Chatbot',
    subtitle: '5 modes, voice input, history & Hindi/Kannada/Hinglish.',
    gradient: 'from-[#7047EB] via-[#3978F6] to-[#19B8A6]',
    icon: Bot,
  },
];

export const HomeDashboardPage: React.FC = () => {
  const { profile, creditSummary, setRoute, quizResults, tasks } = useApp();
  const [search, setSearch] = useState('');
  const [activeSection, setActiveSection] = useState<string>('all');
  const [showExtra, setShowExtra] = useState(false);

  const accuracyPct = useMemo(() => {
    if (!profile || profile.totalAttempted <= 0) return 0;
    return Math.round((profile.totalCorrect / profile.totalAttempted) * 100);
  }, [profile]);

  const featureMap = useMemo(() => {
    const map = new Map<FeatureId, FeatureMeta>();
    for (const f of FEATURES) map.set(f.id, f);
    return map;
  }, []);

  const visibleFeatures = useMemo(() => {
    const q = search.trim().toLowerCase();
    let ids: FeatureId[] = [];
    if (activeSection === 'all') {
      ids = showExtra ? [...CORE_26_FEATURE_IDS, ...EXTRA_TOOL_IDS] : [...CORE_26_FEATURE_IDS];
    } else if (activeSection === 'extras') {
      ids = [...EXTRA_TOOL_IDS];
    } else {
      const sec = NAV_SECTIONS.find((s) => s.id === activeSection);
      ids = sec ? sec.items.map((i) => i.id) : [...CORE_26_FEATURE_IDS];
    }
    const items = ids.map((id) => featureMap.get(id)).filter((f): f is FeatureMeta => Boolean(f));
    if (!q) return items;
    return items.filter(
      (f) =>
        f.title.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
    );
  }, [activeSection, featureMap, search, showExtra]);

  const pendingTasks = tasks.filter((t) => !t.completed).length;

  return (
    <div className="space-y-6 pb-8">
      {/* Welcome Universe Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-[#7047EB]/25 dark:border-[#7047EB]/35 shadow-xl shadow-[#7047EB]/15">
        <img
          src={homeUniverseBanner}
          alt="STUDYVERSE colourful learning universe"
          className="absolute inset-0 h-full w-full object-cover object-right"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#1A0D4A]/95 via-[#2B1478]/82 to-[#1B3A8A]/25" />

        <div className="relative z-10 flex flex-col justify-between gap-6 p-6 sm:p-8 lg:p-10 md:flex-row md:items-center min-h-[240px] sm:min-h-[270px]">
          <div className="max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-[#7DD3FC]">
              <Sparkles className="w-4 h-4 text-[#FF914D]" />
              <span>
                {profile?.displayName ? `Welcome back, ${profile.displayName}` : 'STUDYVERSE Workspace'}
              </span>
              <span className="opacity-50">·</span>
              <span>Class {profile?.gradeLevel || 10}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight leading-[1.12] text-white">
              Your Learning Universe Starts Here!
            </h1>

            <p className="text-sm sm:text-base text-white/85 max-w-xl leading-relaxed">
              Learn smarter, create anything and achieve more with AI.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRoute('dashboard')}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF914D] to-[#E83E8C] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-[#E83E8C]/30 hover:brightness-110 transition cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                Open Notebook
              </button>
              <button
                type="button"
                onClick={() => setRoute('ai-chatbot')}
                className="inline-flex items-center gap-2 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/25 transition cursor-pointer"
              >
                <Bot className="w-4 h-4" />
                AI Chatbot
              </button>
              <button
                type="button"
                onClick={() => setRoute('group-chat')}
                className="inline-flex items-center gap-2 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/25 transition cursor-pointer"
              >
                <MessagesSquare className="w-4 h-4" />
                Group Chat
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Vibrant KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <button
          type="button"
          onClick={() => setRoute('progress-dashboard')}
          className="group text-left rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-4 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Lessons Done</span>
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#7047EB] to-[#3978F6] text-white flex items-center justify-center shadow-sm">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">
            {profile?.lessonsCompleted ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {quizResults.length} quiz{quizResults.length === 1 ? '' : 'zes'} · {pendingTasks} pending
          </div>
        </button>

        <button
          type="button"
          onClick={() => setRoute('study-streak')}
          className="group text-left rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-4 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Study Streak</span>
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#FF914D] to-[#E83E8C] text-white flex items-center justify-center shadow-sm">
              <Flame className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">
            {profile?.streakDays ?? 0} <span className="text-sm font-bold text-slate-400">days</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Best: {profile?.longestStreak ?? 0} days
          </div>
        </button>

        <button
          type="button"
          onClick={() => setRoute('accuracy-check')}
          className="group text-left rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-4 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Accuracy</span>
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#19B8A6] to-[#3978F6] text-white flex items-center justify-center shadow-sm">
              <Target className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">
            {accuracyPct}%
          </div>
          <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#0B0F21] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#19B8A6] to-[#3978F6] transition-all duration-500"
              style={{ width: `${Math.min(100, accuracyPct)}%` }}
            />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setRoute('gamification')}
          className="group text-left rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-4 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Credits</span>
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#E83E8C] to-[#7047EB] text-white flex items-center justify-center shadow-sm">
              <Coins className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">
            {creditSummary ? creditSummary.balance.toLocaleString() : '—'}
          </div>
          <div className="mt-1 flex items-center gap-1 text-xs text-[#7047EB] dark:text-[#C4B5FD] font-semibold">
            <Award className="w-3.5 h-3.5" />
            <span>{profile?.isGuest ? 'Guest pool' : 'Account credits'}</span>
          </div>
        </button>
      </section>

      {/* Collaboration & AI Assistant Spotlight */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#10152B] dark:text-white tracking-tight">
              AI &amp; Collaboration Spaces
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Jump directly into Group Chat and your standalone AI Chatbot.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {SPOTLIGHT_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setRoute(card.id)}
                className={`group relative overflow-hidden rounded-3xl p-5 text-left text-white bg-gradient-to-br ${card.gradient} shadow-lg hover:-translate-y-1 hover:shadow-xl transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[168px]`}
              >
                <div className="absolute -right-6 -top-6 w-28 h-28 rounded-full bg-white/15 blur-xl group-hover:scale-125 transition-transform duration-300" />
                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-inner">
                    <Icon className="w-6 h-6 text-white" />
                  </div>
                  <span className="text-[11px] font-bold tracking-wider uppercase text-white/80">
                    {card.badge}
                  </span>
                </div>
                <div className="relative z-10 mt-5">
                  <div className="flex items-center gap-1.5 text-base font-extrabold tracking-tight">
                    <span>{card.title}</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </div>
                  <p className="mt-1 text-xs text-white/85 leading-relaxed">{card.subtitle}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Interactive 24-Feature Gallery */}
      <section className="rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5 sm:p-6 shadow-sm space-y-5 relative overflow-hidden">
        <div className="sv-top-stripe h-1 w-full absolute top-0 left-0 right-0" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#10152B] dark:text-white tracking-tight">
              All {CORE_26_FEATURE_IDS.length} STUDYVERSE Features
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Explore every learning, productivity, academic, and collaboration tool — available to both guest and signed-in accounts (2 credits per question).
            </p>
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search all ${CORE_26_FEATURE_IDS.length} features...`}
              className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] pl-10 pr-4 py-2 text-sm text-[#10152B] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#7047EB] dark:focus:border-[#A78BFA]"
            />
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            { id: 'all', label: `All ${CORE_26_FEATURE_IDS.length}` },
            ...NAV_SECTIONS.map((s) => ({
              id: s.id,
              label: s.label.charAt(0) + s.label.slice(1).toLowerCase(),
            })),
            { id: 'extras', label: `Extra Tools (${EXTRA_TOOL_IDS.length})` },
          ].map((tab) => {
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#7047EB] via-[#E83E8C] to-[#FF914D] text-white shadow-sm'
                    : 'bg-[#F5F6FC] dark:bg-[#0B0F21] text-slate-600 dark:text-slate-300 border border-[#E4E7F5] dark:border-[#222B52] hover:border-[#7047EB]/50'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Gallery Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {visibleFeatures.map((feat) => {
            const grad = FEATURE_SQUIRCLE_GRADIENTS[feat.id] || 'from-[#7047EB] to-[#3978F6]';
            const isNew = ['group-chat', 'ai-chatbot'].includes(feat.id);
            return (
              <button
                key={feat.id}
                type="button"
                onClick={() => setRoute(feat.id)}
                className="group text-left rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC]/65 dark:bg-[#0B0F21]/70 hover:bg-white dark:hover:bg-[#172042] hover:border-[#7047EB]/50 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${grad} shadow-md flex items-center justify-center text-white shrink-0 ring-1 ring-white/30 group-hover:scale-105 transition-transform`}
                  >
                    <FeatureIcon name={feat.iconName} className="w-5 h-5" />
                  </span>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold">
                    {isNew ? (
                      <span className="text-[#E83E8C] dark:text-[#F472B6] uppercase tracking-wider">New</span>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">{feat.category}</span>
                    )}
                  </div>
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-[#10152B] dark:text-white group-hover:text-[#7047EB] dark:group-hover:text-[#C4B5FD] transition truncate">
                    {feat.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {feat.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {visibleFeatures.length === 0 && (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No features matched &ldquo;{search}&rdquo;. Try clearing your search filter.
          </div>
        )}

        {activeSection === 'all' && !search && (
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={() => setShowExtra((prev) => !prev)}
              className="px-4 py-2 rounded-xl text-xs font-bold border border-[#E4E7F5] dark:border-[#222B52] text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/8 transition cursor-pointer"
            >
              {showExtra ? `Show Core ${CORE_26_FEATURE_IDS.length} Features Only` : `Show ${EXTRA_TOOL_IDS.length} Additional Study Tools Too`}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
