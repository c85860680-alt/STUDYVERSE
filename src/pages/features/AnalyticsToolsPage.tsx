import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Award,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useNotebookBridge } from '../../context/NotebookBridgeContext';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import { CreditBalanceCard } from '../../components/CreditWidget';

const STUDY_DATES_KEY = 'sv_study_dates';
const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function localDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readStoredStudyDates(): string[] {
  try {
    const raw = localStorage.getItem(STUDY_DATES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const AnalyticsToolsPage: React.FC<{ mode: 'progress' | 'accuracy' | 'streak' }> = ({ mode }) => {
  const { profile, quizResults, flashcards, tasks, recordStudyActivity } = useApp();
  const { registerLatestDraft } = useNotebookBridge();

  const today = localDateKey(new Date());
  const nowDate = new Date();
  const [calYear, setCalYear] = useState(nowDate.getFullYear());
  const [calMonth, setCalMonth] = useState(nowDate.getMonth());
  const [selectedDate, setSelectedDate] = useState(today);
  const [checkedDates, setCheckedDates] = useState<string[]>(() => readStoredStudyDates());
  const [showCreditsCard, setShowCreditsCard] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sv_hide_credits_card') !== '1';
    } catch {
      return true;
    }
  });

  const toggleCreditsCard = (visible: boolean) => {
    setShowCreditsCard(visible);
    try {
      localStorage.setItem('sv_hide_credits_card', visible ? '0' : '1');
    } catch {
      // ignore storage errors
    }
  };

  const overallAccuracy = profile?.totalAttempted
    ? Math.round((profile.totalCorrect / profile.totalAttempted) * 100)
    : 0;

  useEffect(() => {
    const label =
      mode === 'accuracy' ? 'Accuracy Checker' : mode === 'streak' ? 'Study Streak' : 'Progress Dashboard';
    registerLatestDraft({
      title: `${label} Snapshot`,
      content: `Lessons completed: ${profile?.lessonsCompleted || 0}\nStudy minutes: ${profile?.totalStudyMinutes || 0}\nOverall accuracy: ${overallAccuracy}% (${profile?.totalCorrect || 0}/${profile?.totalAttempted || 0})\nCurrent streak: ${profile?.streakDays || 0} days (Longest: ${profile?.longestStreak || 0} days)\nFlashcards: ${flashcards.length} (${flashcards.filter((c) => c.mastered).length} mastered)\nTasks completed: ${tasks.filter((t) => t.completed).length}/${tasks.length}`,
      saveAs: 'both',
      sourceType: 'note',
      artifactKind: 'note',
      featureLabel: label,
    });
  }, [mode, profile, overallAccuracy, flashcards, tasks, registerLatestDraft]);

  const subjectStats = useMemo(() => {
    const map = new Map<string, { subject: string; correct: number; total: number; attempts: number }>();
    for (const q of quizResults) {
      const prev = map.get(q.subject) || { subject: q.subject, correct: 0, total: 0, attempts: 0 };
      prev.correct += q.correctCount;
      prev.total += q.totalQuestions;
      prev.attempts += 1;
      map.set(q.subject, prev);
    }
    return Array.from(map.values()).map((row) => ({
      ...row,
      accuracy: row.total ? Math.round((row.correct / row.total) * 100) : 0,
    }));
  }, [quizResults]);

  const weeklyTrend = useMemo(() => {
    const days: { day: string; date: string; minutes: number; quizzes: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = localDateKey(d);
      const dayQuizzes = quizResults.filter((q) => localDateKey(new Date(q.createdAtMs)) === key);
      const mins = dayQuizzes.reduce((sum, q) => sum + Math.max(2, Math.round(q.durationSeconds / 60)), 0);
      days.push({
        day: d.toLocaleDateString(undefined, { weekday: 'short' }),
        date: key,
        minutes: mins,
        quizzes: dayQuizzes.length,
      });
    }
    return days;
  }, [quizResults]);

  const activityByDate = useMemo(() => {
    const map = new Map<string, { quizzes: number; minutes: number; tasksDone: number; flashcards: number; checkedIn: boolean }>();
    const ensure = (key: string) => {
      let row = map.get(key);
      if (!row) {
        row = { quizzes: 0, minutes: 0, tasksDone: 0, flashcards: 0, checkedIn: false };
        map.set(key, row);
      }
      return row;
    };

    for (const q of quizResults) {
      const key = localDateKey(new Date(q.createdAtMs));
      const row = ensure(key);
      row.quizzes += 1;
      row.minutes += Math.max(2, Math.round(q.durationSeconds / 60));
    }
    for (const c of flashcards) {
      const key = localDateKey(new Date(c.createdAtMs));
      ensure(key).flashcards += 1;
    }
    for (const t of tasks) {
      if (t.completed && t.dueDate) {
        ensure(t.dueDate).tasksDone += 1;
      }
    }
    for (const key of checkedDates) {
      ensure(key).checkedIn = true;
    }
    if (profile?.lastStudyDate) {
      const last = profile.lastStudyDate;
      ensure(last).checkedIn = true;
      const streakLen = Math.min(profile.streakDays || 0, 365);
      if (streakLen > 1 && /^\d{4}-\d{2}-\d{2}$/.test(last)) {
        const [yy, mm, dd] = last.split('-').map(Number);
        for (let i = 1; i < streakLen; i++) {
          const d = new Date(yy, mm - 1, dd - i);
          ensure(localDateKey(d)).checkedIn = true;
        }
      }
    }
    return map;
  }, [quizResults, flashcards, tasks, checkedDates, profile?.lastStudyDate, profile?.streakDays]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(calYear, calMonth, 1);
    const startWeekday = firstOfMonth.getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const prevMonthDays = new Date(calYear, calMonth, 0).getDate();
    const cells: { dateKey: string; dayNum: number; inMonth: boolean }[] = [];

    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = new Date(calYear, calMonth - 1, prevMonthDays - i);
      cells.push({ dateKey: localDateKey(d), dayNum: prevMonthDays - i, inMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(calYear, calMonth, day);
      cells.push({ dateKey: localDateKey(d), dayNum: day, inMonth: true });
    }
    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const need = 7 - remainder;
      for (let day = 1; day <= need; day++) {
        const d = new Date(calYear, calMonth + 1, day);
        cells.push({ dateKey: localDateKey(d), dayNum: day, inMonth: false });
      }
    }
    return { cells, daysInMonth };
  }, [calYear, calMonth]);

  const accuracyTrend = useMemo(
    () =>
      [...quizResults]
        .slice(0, 10)
        .reverse()
        .map((q, i) => ({
          name: `#${i + 1}`,
          title: q.title,
          accuracy: q.accuracyPercent,
        })),
    [quizResults]
  );

  const badges = [
    {
      title: 'First Step',
      desc: 'Complete your first study session',
      earned: (profile?.lessonsCompleted || 0) >= 1,
    },
    {
      title: 'Quiz Challenger',
      desc: 'Finish 3 quizzes or mock exams',
      earned: quizResults.length >= 3,
    },
    {
      title: 'Sharp Shooter',
      desc: 'Reach 80%+ overall accuracy',
      earned: (profile?.totalAttempted || 0) >= 5 && overallAccuracy >= 80,
    },
    {
      title: 'Deck Builder',
      desc: 'Create 5 or more flashcards',
      earned: flashcards.length >= 5,
    },
    {
      title: 'Task Finisher',
      desc: 'Complete 3 planner tasks',
      earned: tasks.filter((t) => t.completed).length >= 3,
    },
    {
      title: 'Consistent Week',
      desc: 'Maintain a 7-day study streak',
      earned: (profile?.longestStreak || 0) >= 7,
    },
  ];

  if (mode === 'streak') {
    const monthLabel = new Date(calYear, calMonth, 1).toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });
    const todayDisplay = new Date().toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    const activeThisMonth = calendarCells.cells.filter((c) => c.inMonth && activityByDate.has(c.dateKey)).length;
    const isTodayActive = activityByDate.has(today);
    const selectedActivity = activityByDate.get(selectedDate);
    const [sy, sm, sd] = selectedDate.split('-').map(Number);
    const selectedLabel = new Date(sy, sm - 1, sd).toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });

    const shiftMonth = (delta: number) => {
      const next = new Date(calYear, calMonth + delta, 1);
      setCalYear(next.getFullYear());
      setCalMonth(next.getMonth());
    };

    const jumpToToday = () => {
      const n = new Date();
      setCalYear(n.getFullYear());
      setCalMonth(n.getMonth());
      setSelectedDate(localDateKey(n));
    };

    const handleCheckIn = async () => {
      await recordStudyActivity(15, 1);
      setCheckedDates((prev) => (prev.includes(today) ? prev : [...prev, today].sort()));
      setSelectedDate(today);
      setCalYear(new Date().getFullYear());
      setCalMonth(new Date().getMonth());
    };

    return (
      <div className="space-y-6">
        <div className="rounded-3xl bg-[#10152B] text-white p-7 sm:p-8 flex flex-wrap items-center justify-between gap-6">
          <div>
            <p className="text-xs font-semibold text-[#FF914D] flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5" />
              {todayDisplay}
            </p>
            <h2 className="mt-2 text-4xl font-extrabold tabular-nums">
              {profile?.streakDays ?? 0} Day Streak
            </h2>
            <p className="mt-1.5 text-sm text-slate-300">
              Longest streak: <span className="font-bold text-white tabular-nums">{profile?.longestStreak ?? 0} days</span>
              {' · '}
              Active in {monthLabel}: <span className="font-bold text-[#FDBA74] tabular-nums">{activeThisMonth}/{calendarCells.daysInMonth} days</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SaveToNotebookButton
              draft={{
                title: `Study Streak · ${monthLabel}`,
                content: `Date: ${todayDisplay}\nCurrent streak: ${profile?.streakDays || 0} days\nLongest streak: ${profile?.longestStreak || 0} days\nActive days in ${monthLabel}: ${activeThisMonth}/${calendarCells.daysInMonth}\nLessons completed: ${profile?.lessonsCompleted || 0}\nStudy minutes: ${profile?.totalStudyMinutes || 0}`,
                saveAs: 'both',
                sourceType: 'note',
                artifactKind: 'note',
                featureLabel: 'Study Streak',
              }}
            />
            <button
              type="button"
              onClick={() => void handleCheckIn()}
              className="inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
            >
              {isTodayActive ? <CheckCircle2 className="w-4 h-4" /> : <Flame className="w-4 h-4" />}
              {isTodayActive ? 'Checked In Today' : 'Check In Today'}
            </button>
          </div>
        </div>

        {/* Full Real-World Monthly Calendar */}
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#10152B] dark:text-white">{monthLabel}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Original local calendar showing your real daily study streak and activity.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300 hover:border-[#7047EB] cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={jumpToToday}
                className="px-3.5 py-1.5 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/10 cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300 hover:border-[#7047EB] cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 sm:gap-2 text-center">
            {WEEKDAY_LABELS.map((wd) => (
              <div key={wd} className="text-[11px] font-bold uppercase tracking-wide text-slate-400 py-1">
                {wd}
              </div>
            ))}

            {calendarCells.cells.map((cell) => {
              const info = activityByDate.get(cell.dateKey);
              const isActive = Boolean(info);
              const isToday = cell.dateKey === today;
              const isSelected = cell.dateKey === selectedDate;
              const isFuture = cell.dateKey > today;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => {
                    setSelectedDate(cell.dateKey);
                    if (!cell.inMonth) {
                      const [yy, mm] = cell.dateKey.split('-').map(Number);
                      setCalYear(yy);
                      setCalMonth(mm - 1);
                    }
                  }}
                  className={`relative rounded-xl p-2 sm:p-3 min-h-[60px] sm:min-h-[72px] flex flex-col items-center justify-between border transition cursor-pointer ${
                    !cell.inMonth
                      ? 'opacity-35 border-transparent bg-transparent text-slate-400'
                      : isActive
                      ? 'bg-gradient-to-br from-[#FF914D]/18 to-[#F59E0B]/10 border-[#FF914D]/70 text-[#B45309] dark:text-[#FDBA74]'
                      : isFuture
                      ? 'bg-[#F5F6FC]/50 dark:bg-[#0B0F21]/40 border-[#E4E7F5]/60 dark:border-[#222B52]/60 text-slate-400'
                      : 'bg-[#F5F6FC] dark:bg-[#0B0F21] border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300'
                  } ${isToday ? 'ring-2 ring-[#7047EB] ring-offset-1 dark:ring-offset-[#131936]' : ''} ${
                    isSelected && !isToday ? 'ring-2 ring-[#3978F6]' : ''
                  }`}
                >
                  <div className="w-full flex items-center justify-between">
                    <span className={`text-xs font-extrabold tabular-nums ${isToday ? 'text-[#7047EB] dark:text-[#C4B5FD]' : ''}`}>
                      {cell.dayNum}
                    </span>
                    {isToday && (
                      <span className="hidden sm:inline text-[9px] font-bold uppercase text-[#7047EB] dark:text-[#C4B5FD]">
                        Today
                      </span>
                    )}
                  </div>
                  <Flame
                    className={`w-4 h-4 sm:w-5 sm:h-5 ${
                      isActive ? 'text-[#FF914D] fill-[#FF914D]/30' : 'text-slate-300 dark:text-slate-700'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E4E7F5] dark:border-[#222B52] text-xs">
            <div className="flex flex-wrap items-center gap-4 text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-[#FF914D] fill-[#FF914D]/30" /> Active Streak Day
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm ring-2 ring-[#7047EB] inline-block" /> Today
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-[#F5F6FC] dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52] inline-block" /> No Activity
              </span>
            </div>
            <span className="text-slate-400 font-medium tabular-nums">
              {activeThisMonth} active day{activeThisMonth === 1 ? '' : 's'} this month
            </span>
          </div>

          {/* Selected Date Breakdown */}
          <div className="rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] border border-[#E4E7F5] dark:border-[#222B52] p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD]">{selectedLabel}</p>
              {selectedActivity ? (
                <p className="mt-1 text-xs sm:text-sm text-[#10152B] dark:text-white font-medium">
                  Active streak day · {selectedActivity.quizzes} quiz{selectedActivity.quizzes === 1 ? '' : 'zes'}
                  {' · '}{selectedActivity.flashcards} flashcard{selectedActivity.flashcards === 1 ? '' : 's'}
                  {' · '}{selectedActivity.tasksDone} task{selectedActivity.tasksDone === 1 ? '' : 's'} done
                  {selectedActivity.minutes > 0 ? ` · ${selectedActivity.minutes} min logged` : ''}
                </p>
              ) : (
                <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {selectedDate === today
                    ? 'No activity recorded yet today — click Check In Today to keep your streak going!'
                    : selectedDate > today
                    ? 'Upcoming calendar date.'
                    : 'No study activity logged on this date.'}
                </p>
              )}
            </div>
            {selectedDate === today && !selectedActivity && (
              <button
                type="button"
                onClick={() => void handleCheckIn()}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white sv-gradient-bg cursor-pointer shrink-0"
              >
                <Flame className="w-3.5 h-3.5" /> Check In Now
              </button>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
          <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Achievement Badges</h3>
          <div className="mt-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {badges.map((b) => (
              <div
                key={b.title}
                className={`rounded-xl border p-4 flex items-start gap-3 ${
                  b.earned
                    ? 'border-[#7047EB]/50 bg-[#7047EB]/5 dark:bg-[#7047EB]/15'
                    : 'border-[#E4E7F5] dark:border-[#222B52] opacity-60'
                }`}
              >
                <Award className={`w-5 h-5 shrink-0 mt-0.5 ${b.earned ? 'text-[#7047EB] dark:text-[#A78BFA]' : 'text-slate-400'}`} />
                <div>
                  <div className="text-sm font-bold text-[#10152B] dark:text-white">{b.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{b.desc}</div>
                  <div className="text-[11px] font-semibold mt-1.5 text-[#19B8A6]">
                    {b.earned ? 'Earned' : 'Locked'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'accuracy') {
    return (
      <div className="space-y-6">
        <div className="grid sm:grid-cols-3 gap-4">
          {[
            { label: 'Correct Answers', value: String(profile?.totalCorrect ?? 0), icon: Target },
            { label: 'Attempted Answers', value: String(profile?.totalAttempted ?? 0), icon: TrendingUp },
            { label: 'Overall Accuracy', value: profile?.totalAttempted ? `${overallAccuracy}%` : '—', icon: Award },
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{stat.label}</span>
                <stat.icon className="w-4 h-4 text-[#19B8A6]" />
              </div>
              <div className="mt-2 text-3xl font-extrabold text-[#10152B] dark:text-white tabular-nums">{stat.value}</div>
            </div>
          ))}
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
            <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Accuracy Improvement Trend</h3>
            {accuracyTrend.length === 0 ? (
              <p className="py-16 text-center text-xs text-slate-500">Complete quizzes to visualize your accuracy trend.</p>
            ) : (
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={accuracyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                    <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={12} />
                    <Tooltip />
                    <Line type="monotone" dataKey="accuracy" stroke="#19B8A6" strokeWidth={3} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
            <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Subject-Wise Accuracy</h3>
            {subjectStats.length === 0 ? (
              <p className="py-16 text-center text-xs text-slate-500">No subject records yet.</p>
            ) : (
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={subjectStats}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="subject" stroke="#94a3b8" fontSize={11} />
                    <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={12} />
                    <Tooltip />
                    <Bar dataKey="accuracy" fill="#7047EB" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {showCreditsCard ? (
        <CreditBalanceCard onClose={() => toggleCreditsCard(false)} />
      ) : (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => toggleCreditsCard(true)}
            className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] px-4 py-2 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] hover:bg-[#7047EB]/8 cursor-pointer"
          >
            Show Credits
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Lessons Completed', value: String(profile?.lessonsCompleted ?? 0) },
          { label: 'Quizzes Taken', value: String(quizResults.length) },
          { label: 'Average Accuracy', value: profile?.totalAttempted ? `${overallAccuracy}%` : '—' },
          { label: 'Study Minutes', value: String(profile?.totalStudyMinutes ?? 0) },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{k.label}</div>
            <div className="mt-2 text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">{k.value}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
          <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Weekly Study Activity (Minutes)</h3>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="day" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} />
                <Tooltip />
                <Bar dataKey="minutes" fill="#3978F6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
          <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Subject Statistics</h3>
          {subjectStats.length === 0 ? (
            <p className="py-16 text-center text-xs text-slate-500">Take a quiz or mock exam to populate subject stats.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500 dark:text-slate-400 border-b border-[#E4E7F5] dark:border-[#222B52]">
                  <tr>
                    <th className="py-2">Subject</th>
                    <th className="py-2 text-right">Attempts</th>
                    <th className="py-2 text-right">Correct</th>
                    <th className="py-2 text-right">Accuracy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
                  {subjectStats.map((s) => (
                    <tr key={s.subject}>
                      <td className="py-2.5 font-semibold text-[#10152B] dark:text-white">{s.subject}</td>
                      <td className="py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">{s.attempts}</td>
                      <td className="py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">{s.correct}/{s.total}</td>
                      <td className="py-2.5 text-right tabular-nums font-bold text-[#19B8A6]">{s.accuracy}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
        <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Learning History</h3>
        {quizResults.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No quiz history recorded yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
            {quizResults.slice(0, 10).map((q) => (
              <li key={q.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <div className="font-semibold text-[#10152B] dark:text-white">{q.title}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {q.subject} · {q.source} · {new Date(q.createdAtMs).toLocaleDateString()}
                  </div>
                </div>
                <div className="font-mono text-sm font-bold tabular-nums text-[#7047EB] dark:text-[#A78BFA]">
                  {q.correctCount}/{q.totalQuestions} ({q.accuracyPercent}%)
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
