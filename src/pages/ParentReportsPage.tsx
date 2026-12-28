import React, { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Printer } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const ParentReportsPage: React.FC = () => {
  const { profile, quizResults, tasks, flashcards } = useApp();

  const overallAccuracy = profile?.totalAttempted
    ? Math.round((profile.totalCorrect / profile.totalAttempted) * 100)
    : 0;

  const weeklySummary = useMemo(() => {
    const out: { day: string; quizzes: number; avgScore: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      const matches = quizResults.filter((q) => new Date(q.createdAtMs).toISOString().slice(0, 10) === key);
      const avg = matches.length
        ? Math.round(matches.reduce((sum, q) => sum + q.accuracyPercent, 0) / matches.length)
        : 0;
      out.push({
        day: d.toLocaleDateString(undefined, { weekday: 'short' }),
        quizzes: matches.length,
        avgScore: avg,
      });
    }
    return out;
  }, [quizResults]);

  const completedTasks = tasks.filter((t) => t.completed).length;
  const masteredCards = flashcards.filter((c) => c.mastered).length;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#19B8A6]">Weekly Family Summary</p>
          <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">
            Parent Report for {profile?.displayName || 'Student'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Class {profile?.gradeLevel || 10} · Updated {new Date().toLocaleDateString()}
          </p>
        </div>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-4 py-2 text-xs font-semibold text-[#10152B] dark:text-white hover:border-[#7047EB] cursor-pointer print:hidden"
        >
          <Printer className="w-4 h-4" /> Print Summary
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Lessons Completed', value: String(profile?.lessonsCompleted ?? 0) },
          { label: 'Study Time Logged', value: `${profile?.totalStudyMinutes ?? 0} mins` },
          { label: 'Quiz Accuracy', value: profile?.totalAttempted ? `${overallAccuracy}%` : '—' },
          { label: 'Active Study Streak', value: `${profile?.streakDays ?? 0} days` },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5">
            <div className="text-xs text-slate-500 dark:text-slate-400">{k.label}</div>
            <div className="mt-2 text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">{k.value}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
          <h3 className="text-sm font-bold text-[#10152B] dark:text-white">7-Day Average Quiz Score (%)</h3>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklySummary}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="day" stroke="#94a3b8" fontSize={12} />
                <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={12} />
                <Tooltip />
                <Bar dataKey="avgScore" fill="#19B8A6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4">
          <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Learning Snapshot</h3>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-[#E4E7F5] dark:border-[#222B52]">
              <span className="text-slate-600 dark:text-slate-300">Planner tasks done</span>
              <span className="font-bold tabular-nums text-[#10152B] dark:text-white">{completedTasks}/{tasks.length}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-[#E4E7F5] dark:border-[#222B52]">
              <span className="text-slate-600 dark:text-slate-300">Flashcards mastered</span>
              <span className="font-bold tabular-nums text-[#10152B] dark:text-white">{masteredCards}/{flashcards.length}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-slate-600 dark:text-slate-300">Total assessments</span>
              <span className="font-bold tabular-nums text-[#10152B] dark:text-white">{quizResults.length}</span>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-2">
            {profile?.totalAttempted
              ? overallAccuracy >= 80
                ? 'Strong accuracy across recent quizzes. Encourage exploring harder mock exams next.'
                : 'Steady effort logged. Reviewing missed quiz explanations and flashcards will help lift scores.'
              : 'Once quizzes and study tasks are completed, weekly insights will populate here automatically.'}
          </p>
        </div>
      </div>
    </div>
  );
};
