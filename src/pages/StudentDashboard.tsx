import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Flame,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  BookOpen,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FEATURES } from '../data/catalog';
import { FeatureIcon } from '../components/FeatureIcon';
import { FeatureSquircleGrid, FEATURE_SQUIRCLE_GRADIENTS } from '../components/FeatureSquircleDock';
import type { FeatureCategory, FeatureId } from '../types/studyverse';

const CATEGORIES: FeatureCategory[] = ['All', 'AI Tools', 'Exams & Practice', 'Organization', 'Analytics', 'Collaboration', 'Portals'];

export const StudentDashboard: React.FC = () => {
  const {
    profile,
    isServerAdmin,
    setRoute,
    updateGradeLevel,
    quizResults,
    tasks,
    flashcards,
    notes,
    t,
  } = useApp();
  const [category, setCategory] = useState<FeatureCategory>('All');
  const [search, setSearch] = useState('');

  const accuracy = useMemo(() => {
    if (!profile || profile.totalAttempted === 0) return 0;
    return Math.round((profile.totalCorrect / profile.totalAttempted) * 100);
  }, [profile]);

  const upcomingTasks = useMemo(
    () => tasks.filter((tk) => !tk.completed).slice(0, 4),
    [tasks]
  );

  const recentActivity = useMemo(() => {
    const items: { id: string; title: string; meta: string; target: FeatureId }[] = [];
    for (const q of quizResults.slice(0, 3)) {
      items.push({
        id: q.id,
        title: q.title,
        meta: `${q.subject} · ${q.accuracyPercent}% accuracy`,
        target: q.source === 'mock-exam' ? 'mock-exams' : q.source === 'answer-timer' ? 'answer-timer' : 'notes-to-quiz',
      });
    }
    for (const n of notes.slice(0, 2)) {
      items.push({
        id: n.id,
        title: n.title,
        meta: `${n.subject} · Saved note`,
        target: 'offline-mode',
      });
    }
    return items.slice(0, 5);
  }, [quizResults, notes]);

  const filteredFeatures = useMemo(() => {
    const q = search.trim().toLowerCase();
    return FEATURES.filter((f) => {
      const catOk = category === 'All' || f.category === category;
      const searchOk = !q || f.title.toLowerCase().includes(q) || f.description.toLowerCase().includes(q);
      return catOk && searchOk;
    });
  }, [category, search]);

  const recommended: { id: FeatureId; title: string; reason: string; accent: string }[] = [
    {
      id: 'ai-tutor',
      title: 'Ask AI Tutor a question',
      reason: `Fast answers for Class ${profile?.gradeLevel || 10} with helpful emojis`,
      accent: 'from-[#7047EB] to-[#3978F6]',
    },
    {
      id: 'notes-to-quiz',
      title: 'Turn notes into a quick quiz',
      reason: 'Boost retention with instant active recall',
      accent: 'from-[#E83E8C] to-[#FF914D]',
    },
    {
      id: 'flashcards',
      title: flashcards.length ? `Review ${flashcards.filter((c) => !c.mastered).length} cards` : 'Create your first flashcard deck',
      reason: 'Available offline anytime',
      accent: 'from-[#19B8A6] to-[#3978F6]',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Positive Vibrant Welcome Banner */}
      <section className="sv-positive-banner rounded-3xl border border-[#7047EB]/20 dark:border-[#7047EB]/35 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 relative overflow-hidden">
        <div className="sv-top-stripe h-1.5 w-full absolute top-0 left-0 right-0" />
        <div className="pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD]">
              <Sparkles className="w-3.5 h-3.5" />
              {profile?.isGuest ? 'Guest Workspace · Saved Locally' : `${profile?.role || 'student'} workspace`}
            </span>
            {isServerAdmin && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#E83E8C] dark:text-[#F9A8D4]">
                <ShieldCheck className="w-3.5 h-3.5" />
                Verified Admin
              </span>
            )}
          </div>
          <h2 className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#10152B] dark:text-white">
            {t('welcomeBack')}, <span className="sv-gradient-text">{profile?.displayName || 'Learner'}</span>!
          </h2>
          <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200 max-w-xl">
            {t('tagline')} You are doing great — pick any colorful tool in your launcher below to keep growing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {isServerAdmin && (
            <button
              onClick={() => setRoute('admin')}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-gradient-to-r from-[#E83E8C] to-[#7047EB] hover:opacity-95 transition shadow-md cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              Admin Panel
            </button>
          )}
          {profile?.isGuest && (
            <button
              onClick={() => setRoute('auth')}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold text-white sv-guest-btn hover:opacity-95 transition shadow-md cursor-pointer whitespace-nowrap"
            >
              <UserCheck className="w-4 h-4" />
              Sign In &amp; Sync
            </button>
          )}
          <div className="flex items-center gap-2 rounded-xl border border-[#7047EB]/25 dark:border-[#7047EB]/40 bg-white/90 dark:bg-[#10152B]/80 px-3 py-2 shadow-sm">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('classLabel')}:</span>
            <select
              value={profile?.gradeLevel || 10}
              onChange={(e) => void updateGradeLevel(Number(e.target.value))}
              className="bg-transparent text-xs font-bold text-[#10152B] dark:text-white focus:outline-none cursor-pointer"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((g) => (
                <option key={g} value={g} className="bg-white dark:bg-[#131936]">{g}</option>
              ))}
            </select>
          </div>
          <button
            onClick={() => setRoute('ai-tutor')}
            className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white sv-gradient-bg hover:opacity-95 transition shadow-md cursor-pointer whitespace-nowrap"
          >
            Start Studying
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Vibrant Positive KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: t('lessonsCompleted'),
            value: String(profile?.lessonsCompleted ?? 0),
            icon: BookOpen,
            grad: 'from-[#7047EB] to-[#3978F6]',
            border: 'border-[#7047EB]/20 dark:border-[#7047EB]/35',
            wash: 'from-[#7047EB]/6 via-white to-white dark:from-[#7047EB]/18 dark:via-[#131936] dark:to-[#131936]',
          },
          {
            label: t('accuracy'),
            value: profile?.totalAttempted ? `${accuracy}%` : '—',
            icon: Target,
            grad: 'from-[#19B8A6] to-[#10B981]',
            border: 'border-[#19B8A6]/25 dark:border-[#19B8A6]/35',
            wash: 'from-[#19B8A6]/8 via-white to-white dark:from-[#19B8A6]/18 dark:via-[#131936] dark:to-[#131936]',
          },
          {
            label: t('studyStreak'),
            value: `${profile?.streakDays ?? 0} ${t('days')}`,
            icon: Flame,
            grad: 'from-[#FF914D] to-[#E83E8C]',
            border: 'border-[#FF914D]/25 dark:border-[#FF914D]/35',
            wash: 'from-[#FF914D]/8 via-white to-white dark:from-[#FF914D]/18 dark:via-[#131936] dark:to-[#131936]',
          },
          {
            label: t('studyTime'),
            value: `${profile?.totalStudyMinutes ?? 0} ${t('mins')}`,
            icon: Clock,
            grad: 'from-[#3978F6] to-[#7047EB]',
            border: 'border-[#3978F6]/25 dark:border-[#3978F6]/35',
            wash: 'from-[#3978F6]/8 via-white to-white dark:from-[#3978F6]/18 dark:via-[#131936] dark:to-[#131936]',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className={`rounded-2xl bg-gradient-to-br ${kpi.wash} border ${kpi.border} p-5 shadow-sm`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{kpi.label}</span>
              <span className={`sv-squircle-icon w-9 h-9 bg-gradient-to-br ${kpi.grad} text-white flex items-center justify-center shadow-md`}>
                <kpi.icon className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-3 text-2xl sm:text-3xl font-extrabold text-[#10152B] dark:text-white tabular-nums">
              {kpi.value}
            </div>
          </div>
        ))}
      </section>

      {/* Activity, Tasks, Recommendations */}
      <section className="grid lg:grid-cols-3 gap-6">
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#7047EB]/18 dark:border-[#222B52] p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#7047EB]" />
            <h3 className="text-sm font-bold text-[#10152B] dark:text-white">{t('recentActivity')}</h3>
          </div>
          {recentActivity.length === 0 ? (
            <div className="mt-4 py-6 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">Ready to start your first winning streak!</p>
              <button
                onClick={() => setRoute('notes-to-quiz')}
                className="mt-3 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] hover:underline cursor-pointer"
              >
                Take your first quiz
              </button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
              {recentActivity.map((item) => (
                <li key={item.id} className="py-3">
                  <button
                    onClick={() => setRoute(item.target)}
                    className="w-full text-left hover:opacity-80 cursor-pointer"
                  >
                    <div className="text-sm font-semibold text-[#10152B] dark:text-white truncate">{item.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.meta}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#19B8A6]/22 dark:border-[#222B52] p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#19B8A6]" />
              <h3 className="text-sm font-bold text-[#10152B] dark:text-white">{t('upcomingTasks')}</h3>
            </div>
            <button onClick={() => setRoute('study-planner')} className="text-xs font-bold text-[#0F9486] dark:text-[#5EEAD4] hover:underline cursor-pointer">
              Open Planner
            </button>
          </div>
          {upcomingTasks.length === 0 ? (
            <div className="mt-4 py-6 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">All caught up! Add tasks in Study Planner.</p>
              <button
                onClick={() => setRoute('study-planner')}
                className="mt-3 text-xs font-bold text-[#3978F6] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                Add study task
              </button>
            </div>
          ) : (
            <ul className="mt-4 divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
              {upcomingTasks.map((tk) => (
                <li key={tk.id} className="py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#10152B] dark:text-white truncate">{tk.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {tk.subject} · {tk.dueDate}
                    </div>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-[#19B8A6] shrink-0" />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#FF914D]/22 dark:border-[#222B52] p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF914D]" />
            <h3 className="text-sm font-bold text-[#10152B] dark:text-white">{t('recommended')}</h3>
          </div>
          <div className="mt-4 space-y-2.5">
            {recommended.map((rec) => (
              <button
                key={rec.id}
                onClick={() => setRoute(rec.id)}
                className="group w-full text-left rounded-xl p-3 bg-[#F5F6FC] dark:bg-[#0B0F21] hover:bg-white dark:hover:bg-[#192249] border border-transparent hover:border-[#7047EB]/30 transition flex items-center gap-3 cursor-pointer"
              >
                <span className={`sv-squircle-icon w-9 h-9 bg-gradient-to-br ${rec.accent} text-white flex items-center justify-center shrink-0 shadow-sm`}>
                  <FeatureIcon
                    name={FEATURES.find((f) => f.id === rec.id)?.iconName || 'MessageSquare'}
                    className="w-4 h-4"
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-[#10152B] dark:text-white truncate">{rec.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{rec.reason}</div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#7047EB] dark:text-[#C4B5FD] shrink-0 group-hover:translate-x-0.5 transition-transform" />
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom Section: All 22 Features in Square-Circular (Squircle) Launcher */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-xl font-extrabold text-[#10152B] dark:text-white">{t('allFeatures')}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Tap any colorful squircle icon below to jump straight into your study tool.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchFeatures')}
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] pl-9 pr-3 py-2 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                category === cat
                  ? 'sv-gradient-bg text-white shadow-sm'
                  : 'bg-white dark:bg-[#131936] text-slate-600 dark:text-slate-300 border border-[#E4E7F5] dark:border-[#222B52] hover:border-[#7047EB]/50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {filteredFeatures.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-10 text-center text-sm text-slate-500">
            No learning tools match your search.
          </div>
        ) : (
          <FeatureSquircleGrid
            features={filteredFeatures}
            onSelect={(id) => setRoute(id)}
            title="All Study Tools Launcher"
            subtitle="Every AI tutor, quiz builder, note scanner, planner, and portal arranged in clean square tiles."
          />
        )}

        {/* Quick Reference Row highlighting tool descriptions when searching */}
        {search.trim().length > 0 && filteredFeatures.length > 0 && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
            {filteredFeatures.map((feat) => (
              <button
                key={feat.id}
                onClick={() => setRoute(feat.id)}
                className="group text-left rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-4 hover:border-[#7047EB]/60 transition flex items-center gap-3 cursor-pointer"
              >
                <span className={`sv-squircle-icon w-11 h-11 bg-gradient-to-br ${FEATURE_SQUIRCLE_GRADIENTS[feat.id]} text-white flex items-center justify-center shrink-0 shadow-md`}>
                  <FeatureIcon name={feat.iconName} className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#10152B] dark:text-white truncate">{feat.title}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 line-clamp-1 mt-0.5">{feat.description}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
