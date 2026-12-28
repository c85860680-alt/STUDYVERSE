import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { apiGet } from '../lib/api';
import { db } from '../lib/firebase';
import { StudyverseSpinner } from '../components/Brand';
import type { LanguageCode } from '../types/studyverse';

interface AdminOverview {
  verified: boolean;
  adminEmail: string;
  adminUid: string;
  aiConfigured: boolean;
  firebaseProjectId: string | null;
  checkedAt: string;
}

interface UserRow {
  uid: string;
  displayName: string;
  email: string;
  role: string;
  gradeLevel: number;
  lessonsCompleted: number;
  streakDays: number;
}

interface ContactRow {
  id: string;
  name: string;
  email: string;
  message: string;
}

export const AdminDashboard: React.FC = () => {
  const [status, setStatus] = useState<'verifying' | 'authorized' | 'denied'>('verifying');
  const [error, setError] = useState('');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [contacts, setContacts] = useState<ContactRow[]>([]);

  // Platform settings
  const [announcement, setAnnouncement] = useState('');
  const [allowGuestMode, setAllowGuestMode] = useState(true);
  const [defaultLanguage, setDefaultLanguage] = useState<LanguageCode>('en');
  const [settingsMsg, setSettingsMsg] = useState('');

  useEffect(() => {
    let active = true;
    const verifyAndLoad = async () => {
      try {
        // Strict server-side token & admin role verification
        const data = await apiGet<AdminOverview>('/api/admin/overview');
        if (!active) return;
        setOverview(data);
        setStatus('authorized');

        const [usersSnap, contactSnap, settingSnap] = await Promise.all([
          getDocs(query(collection(db, 'users'), limit(100))),
          getDocs(query(collection(db, 'contactSubmissions'), limit(50))),
          getDoc(doc(db, 'settings', 'platform')),
        ]);
        if (!active) return;

        setUsers(
          usersSnap.docs.map((d) => {
            const u = d.data();
            return {
              uid: d.id,
              displayName: String(u.displayName || 'User'),
              email: String(u.email || ''),
              role: String(u.role || 'student'),
              gradeLevel: Number(u.gradeLevel) || 10,
              lessonsCompleted: Number(u.lessonsCompleted) || 0,
              streakDays: Number(u.streakDays) || 0,
            };
          })
        );
        setContacts(
          contactSnap.docs.map((d) => {
            const c = d.data();
            return {
              id: d.id,
              name: String(c.name || ''),
              email: String(c.email || ''),
              message: String(c.message || ''),
            };
          })
        );
        if (settingSnap.exists()) {
          const s = settingSnap.data();
          setAnnouncement(String(s.announcement || ''));
          setAllowGuestMode(Boolean(s.allowGuestMode));
          setDefaultLanguage((s.defaultLanguage as LanguageCode) || 'en');
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Admin verification failed.');
        setStatus('denied');
      }
    };
    void verifyAndLoad();
    return () => {
      active = false;
    };
  }, []);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsMsg('');
    try {
      await setDoc(doc(db, 'settings', 'platform'), {
        announcement: announcement.trim().slice(0, 240),
        allowGuestMode,
        defaultLanguage,
        updatedAt: serverTimestamp(),
      });
      setSettingsMsg('Platform settings saved.');
    } catch (err) {
      setSettingsMsg(err instanceof Error ? err.message : 'Could not save settings.');
    }
  };

  const deleteContact = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'contactSubmissions', id));
      setContacts((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove message.');
    }
  };

  if (status === 'verifying') {
    return (
      <div className="py-24 flex justify-center">
        <StudyverseSpinner label="Verifying administrator credentials with server..." />
      </div>
    );
  }

  if (status === 'denied') {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-12 text-center max-w-lg mx-auto">
        <Lock className="w-10 h-10 mx-auto text-rose-500" />
        <h2 className="mt-4 text-xl font-bold text-[#10152B] dark:text-white">Access Restricted</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{error}</p>
      </div>
    );
  }

  const studentCount = users.filter((u) => u.role === 'student').length;
  const teacherCount = users.filter((u) => u.role === 'teacher').length;
  const activeCount = users.filter((u) => u.lessonsCompleted > 0 || u.streakDays > 0).length;

  const roleChartData = [
    { role: 'Students', count: studentCount },
    { role: 'Teachers', count: teacherCount },
    { role: 'Parents', count: users.filter((u) => u.role === 'parent').length },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-[#10152B] text-white p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#7047EB]/30 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-[#A78BFA]" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold">Admin Console</h2>
            <p className="text-xs text-slate-300">
              Server-verified session: {overview?.adminEmail} · AI {overview?.aiConfigured ? 'Configured' : 'Missing Key'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Registered Users', value: String(users.length) },
          { label: 'Students', value: String(studentCount) },
          { label: 'Teacher Accounts', value: String(teacherCount) },
          { label: 'Active Learners', value: String(activeCount) },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-5">
            <div className="text-xs text-slate-500 dark:text-slate-400">{k.label}</div>
            <div className="mt-2 text-2xl font-extrabold text-[#10152B] dark:text-white tabular-nums">{k.value}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
          <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Accounts by Role</h3>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={roleChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="role" stroke="#94a3b8" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={12} />
                <Tooltip />
                <Bar dataKey="count" fill="#7047EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <form
          onSubmit={(e) => void saveSettings(e)}
          className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Platform Settings</h3>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Banner Announcement</label>
            <input
              type="text"
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              placeholder="Optional announcement for learners..."
              className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={allowGuestMode}
                onChange={(e) => setAllowGuestMode(e.target.checked)}
                className="rounded accent-[#7047EB]"
              />
              Allow Guest Mode
            </label>
            <select
              value={defaultLanguage}
              onChange={(e) => setDefaultLanguage(e.target.value as LanguageCode)}
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-1.5 text-xs font-semibold text-[#10152B] dark:text-white"
            >
              <option value="en">Default: English</option>
              <option value="hi">Default: Hindi</option>
              <option value="kn">Default: Kannada</option>
            </select>
          </div>
          {settingsMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{settingsMsg}</p>}
          <button
            type="submit"
            className="rounded-xl px-5 py-2 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
          >
            Save Settings
          </button>
        </form>
      </div>

      {/* User Directory */}
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
        <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Registered Accounts</h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500 border-b border-[#E4E7F5] dark:border-[#222B52]">
              <tr>
                <th className="py-2">Name</th>
                <th className="py-2">Email</th>
                <th className="py-2">Role</th>
                <th className="py-2 text-right">Class</th>
                <th className="py-2 text-right">Lessons</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-xs text-slate-500">No user profiles registered yet.</td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-2.5 font-semibold text-[#10152B] dark:text-white">{u.displayName}</td>
                    <td className="py-2.5 text-slate-500 dark:text-slate-400">{u.email || '—'}</td>
                    <td className="py-2.5 capitalize text-slate-700 dark:text-slate-200">{u.role}</td>
                    <td className="py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-300">{u.gradeLevel}</td>
                    <td className="py-2.5 text-right tabular-nums font-semibold text-[#7047EB] dark:text-[#A78BFA]">{u.lessonsCompleted}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Contact Submissions */}
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
        <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Contact Messages</h3>
        {contacts.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No contact submissions received yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
            {contacts.map((c) => (
              <li key={c.id} className="py-3 flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-[#10152B] dark:text-white">
                    {c.name} <span className="text-xs font-normal text-slate-400">· {c.email}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{c.message}</p>
                </div>
                <button
                  onClick={() => void deleteContact(c.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                  aria-label="Delete message"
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
};
