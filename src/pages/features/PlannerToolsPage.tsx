import React, { useMemo, useState } from 'react';
import { BellRing, CalendarDays, CheckCircle2, Circle, ListTodo, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SUBJECTS } from '../../data/catalog';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import { StudyFileUploadButton } from '../../components/FileUploadButton';

export const PlannerToolsPage: React.FC<{ mode: 'planner' | 'reminders' }> = ({ mode }) => {
  const { language, tasks, saveTask, updateTask, deleteTask, reminders, saveReminder, toggleReminder, deleteReminder } = useApp();
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [uploadNotice, setUploadNotice] = useState('');

  // Task form
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('16:00');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');

  // Reminder form
  const [remTitle, setRemTitle] = useState('');
  const [remSubject, setRemSubject] = useState(SUBJECTS[0]);
  const [remTime, setRemTime] = useState(() => {
    const d = new Date(Date.now() + 3600_000);
    return d.toISOString().slice(0, 16);
  });
  const [repeatDaily, setRepeatDaily] = useState(true);
  const [notifStatus, setNotifStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await saveTask({
      title: title.trim(),
      subject,
      dueDate,
      startTime,
      durationMinutes: Number(durationMinutes) || 30,
      priority,
      completed: false,
    });
    setTitle('');
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim()) return;
    await saveReminder({
      title: remTitle.trim(),
      subject: remSubject,
      scheduledAt: remTime,
      repeatDaily,
      completed: false,
    });
    setRemTitle('');
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification('STUDYVERSE Reminder Scheduled', {
        body: `${remTitle.trim()} (${remSubject})`,
      });
    }
  };

  const requestNotifPermission = async () => {
    if (typeof Notification === 'undefined') {
      setNotifStatus('unsupported');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifStatus(perm);
  };

  const weekDays = useMemo(() => {
    const arr: string[] = [];
    const now = new Date();
    const start = new Date(now);
    start.setDate(now.getDate() - now.getDay());
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      arr.push(d.toISOString().slice(0, 10));
    }
    return arr;
  }, []);

  if (mode === 'reminders') {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">Revision Reminders</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Schedule upcoming revision sessions with optional daily browser notifications.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StudyFileUploadButton
              compact
              language={language}
              label="Upload Schedule"
              onExtracted={(res) => {
                const firstLine = res.content.split('\n').map((l) => l.trim()).find(Boolean) || res.title;
                setRemTitle(firstLine.replace(/^[-*•\d.)\s]+/, '').slice(0, 100));
                setUploadNotice(`Loaded "${res.fileName}" into the reminder title — review time and click Add.`);
                setTimeout(() => setUploadNotice(''), 4500);
              }}
              onError={(msg) => setUploadNotice(msg)}
            />
            {reminders.length > 0 && (
              <SaveToNotebookButton
                compact
                draft={{
                  title: 'Revision Reminders',
                  content: reminders
                    .map((r) => `- [${r.completed ? 'x' : ' '}] ${r.title} (${r.subject}) · ${r.scheduledAt}${r.repeatDaily ? ' · Daily' : ''}`)
                    .join('\n'),
                  saveAs: 'both',
                  sourceType: 'note',
                  artifactKind: 'note',
                  featureLabel: 'Revision Reminders',
                }}
              />
            )}
            <button
              onClick={() => void requestNotifPermission()}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-4 py-2 text-xs font-semibold text-[#10152B] dark:text-white hover:border-[#7047EB] cursor-pointer"
            >
              <BellRing className="w-4 h-4 text-[#7047EB] dark:text-[#A78BFA]" />
              {notifStatus === 'granted'
              ? 'Notifications Enabled'
              : notifStatus === 'denied'
              ? 'Blocked in Browser'
              : notifStatus === 'unsupported'
              ? 'Notifications Unavailable'
              : 'Enable Daily Notifications'}
            </button>
          </div>
        </div>

        {uploadNotice && (
          <div className="rounded-xl bg-[#7047EB]/10 border border-[#7047EB]/30 px-4 py-2.5 text-xs font-medium text-[#7047EB] dark:text-[#C4B5FD]">
            {uploadNotice}
          </div>
        )}

        <form
          onSubmit={(e) => void handleAddReminder(e)}
          className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Reminder Title</label>
            <input
              type="text"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              placeholder="Revise Optics formulas"
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Subject</label>
            <select
              value={remSubject}
              onChange={(e) => setRemSubject(e.target.value)}
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
            >
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Date &amp; Time</label>
            <input
              type="datetime-local"
              value={remTime}
              onChange={(e) => setRemTime(e.target.value)}
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
              required
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={repeatDaily}
                onChange={(e) => setRepeatDaily(e.target.checked)}
                className="rounded accent-[#7047EB]"
              />
              Daily
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add
            </button>
          </div>
        </form>

        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
          <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Upcoming Revisions</h3>
          {reminders.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No revision reminders scheduled yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
              {reminders.map((r) => (
                <li key={r.id} className="py-3.5 flex items-center justify-between gap-3">
                  <button
                    onClick={() => void toggleReminder(r.id, !r.completed)}
                    className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
                  >
                    {r.completed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-300 dark:text-slate-600 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className={`text-sm font-semibold truncate ${r.completed ? 'line-through text-slate-400' : 'text-[#10152B] dark:text-white'}`}>
                        {r.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {r.subject} · {r.scheduledAt.replace('T', ' ')}{r.repeatDaily ? ' · Repeats daily' : ''}
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => void deleteReminder(r.id)}
                    className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                    aria-label="Delete reminder"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">Study Planner</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tasks.filter((t) => t.completed).length} of {tasks.length} tasks completed
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StudyFileUploadButton
            compact
            language={language}
            label="Upload Syllabus"
            onExtracted={async (res) => {
              const lines = res.content
                .split('\n')
                .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
                .filter((l) => l.length >= 4 && l.length <= 100)
                .slice(0, 6);
              if (lines.length > 0) {
                for (const item of lines) {
                  await saveTask({
                    title: item,
                    subject,
                    dueDate,
                    startTime,
                    durationMinutes: Number(durationMinutes) || 30,
                    priority,
                    completed: false,
                  });
                }
                setUploadNotice(`Added ${lines.length} study task(s) from ${res.fileName}.`);
              } else {
                setTitle(res.title.replace(/\.[^.]+$/, ''));
                setUploadNotice(`Loaded "${res.fileName}" into the task title.`);
              }
              setTimeout(() => setUploadNotice(''), 4500);
            }}
            onError={(msg) => setUploadNotice(msg)}
          />
          {tasks.length > 0 && (
            <SaveToNotebookButton
              compact
              draft={{
                title: 'Study Planner Schedule',
                content: tasks
                  .map((t) => `- [${t.completed ? 'x' : ' '}] ${t.title} (${t.subject}) · ${t.dueDate} at ${t.startTime} (${t.durationMinutes} min, ${t.priority})`)
                  .join('\n'),
                saveAs: 'both',
                sourceType: 'note',
                artifactKind: 'note',
                featureLabel: 'Study Planner',
              }}
            />
          )}
          <div className="inline-flex p-1 rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21]">
            <button
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                view === 'list' ? 'bg-white dark:bg-[#1C244A] text-[#10152B] dark:text-white shadow-sm' : 'text-slate-500'
              }`}
            >
              <ListTodo className="w-3.5 h-3.5" /> Schedule
            </button>
            <button
              onClick={() => setView('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                view === 'calendar' ? 'bg-white dark:bg-[#1C244A] text-[#10152B] dark:text-white shadow-sm' : 'text-slate-500'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" /> Calendar
            </button>
          </div>
        </div>
      </div>

      {uploadNotice && (
        <div className="rounded-xl bg-[#7047EB]/10 border border-[#7047EB]/30 px-4 py-2.5 text-xs font-medium text-[#7047EB] dark:text-[#C4B5FD]">
          {uploadNotice}
        </div>
      )}

      {/* Add Task */}
      <form
        onSubmit={(e) => void handleAddTask(e)}
        className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
      >
        <div className="lg:col-span-2">
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Task Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Solve 10 quadratic equations"
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Subject</label>
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
          >
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Date</label>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Minutes / Time</label>
          <div className="flex gap-1.5">
            <input
              type="number"
              min={5}
              max={240}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-16 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2 py-2 text-sm text-[#10152B] dark:text-white tabular-nums"
            />
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="flex-1 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2 py-2 text-xs text-[#10152B] dark:text-white"
            />
          </div>
        </div>
        <div className="flex gap-2 items-center">
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')}
            className="w-24 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2 py-2 text-xs text-[#10152B] dark:text-white"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <button
            type="submit"
            className="flex-1 rounded-xl py-2 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
          >
            Add
          </button>
        </div>
      </form>

      {view === 'list' ? (
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
          {tasks.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No study tasks planned yet. Add your first session above.
            </p>
          ) : (
            <ul className="divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
              {tasks.map((tk) => (
                <li key={tk.id} className="py-3.5 flex items-center justify-between gap-3">
                  <button
                    onClick={() => void updateTask(tk.id, { completed: !tk.completed })}
                    className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
                  >
                    {tk.completed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-300 dark:text-slate-600 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className={`text-sm font-semibold truncate ${tk.completed ? 'line-through text-slate-400' : 'text-[#10152B] dark:text-white'}`}>
                        {tk.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {tk.subject} · {tk.dueDate} at {tk.startTime} · {tk.durationMinutes} min · {tk.priority} priority
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => void deleteTask(tk.id)}
                    className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                    aria-label="Delete task"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((day) => {
            const dObj = new Date(`${day}T12:00:00`);
            const dayTasks = tasks.filter((t) => t.dueDate === day);
            const isToday = day === new Date().toISOString().slice(0, 10);
            return (
              <div
                key={day}
                className={`rounded-2xl bg-white dark:bg-[#131936] border p-4 min-h-[160px] ${
                  isToday ? 'border-[#7047EB]' : 'border-[#E4E7F5] dark:border-[#222B52]'
                }`}
              >
                <div className="text-xs font-bold text-[#10152B] dark:text-white">
                  {dObj.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}
                </div>
                <div className="mt-3 space-y-2">
                  {dayTasks.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No tasks</p>
                  ) : (
                    dayTasks.map((tk) => (
                      <button
                        key={tk.id}
                        onClick={() => void updateTask(tk.id, { completed: !tk.completed })}
                        className={`w-full text-left rounded-lg p-2 text-[11px] font-medium cursor-pointer ${
                          tk.completed
                            ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 line-through'
                            : 'bg-[#F5F6FC] dark:bg-[#0B0F21] text-[#10152B] dark:text-white'
                        }`}
                      >
                        <div className="truncate font-semibold">{tk.title}</div>
                        <div className="text-[10px] opacity-75">{tk.startTime} · {tk.subject}</div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
