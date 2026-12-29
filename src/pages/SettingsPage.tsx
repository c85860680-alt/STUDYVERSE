import React, { useEffect, useState } from 'react';
import {
  Award,
  Check,
  Coins,
  Globe,
  LogOut,
  Moon,
  Save,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import type { LanguageCode } from '../types/studyverse';

export const SettingsPage: React.FC = () => {
  const {
    profile,
    firebaseUser,
    theme,
    toggleTheme,
    language,
    setLanguage,
    updateDisplayName,
    updateGradeLevel,
    creditSummary,
    setRoute,
    logout,
  } = useApp();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [gradeLevel, setGradeLevel] = useState(profile?.gradeLevel || 10);
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const canSaveUsername = Boolean(firebaseUser && !profile?.isGuest && isFirebaseConfigured);

  useEffect(() => {
    setDisplayName(profile?.displayName || '');
    setGradeLevel(profile?.gradeLevel || 10);
  }, [profile?.displayName, profile?.gradeLevel]);

  useEffect(() => {
    if (!canSaveUsername || !firebaseUser) return;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'chatProfiles', firebaseUser.uid));
        if (snap.exists()) {
          const d = snap.data();
          setUsername(String(d.username || ''));
          setBio(String(d.bio || ''));
        }
      } catch {
        // Ignore fetch errors
      }
    })();
  }, [canSaveUsername, firebaseUser]);

  const handleSave = async () => {
    setError('');
    setStatus('');
    setSaving(true);
    try {
      const cleanName = displayName.trim();
      if (cleanName && cleanName !== profile?.displayName) {
        await updateDisplayName(cleanName);
      }
      if (gradeLevel !== profile?.gradeLevel) {
        await updateGradeLevel(gradeLevel);
      }
      if (canSaveUsername && firebaseUser && username.trim()) {
        const cleanUsername = username.trim().replace(/[^a-zA-Z0-9_.]/g, '');
        if (cleanUsername.length < 3 || cleanUsername.length > 28) {
          setError('Username must be 3–28 characters (letters, numbers, underscore, or dot).');
          setSaving(false);
          return;
        }
        await setDoc(doc(db, 'chatProfiles', firebaseUser.uid), {
          uid: firebaseUser.uid,
          username: cleanUsername,
          usernameLower: cleanUsername.toLowerCase(),
          displayName: (cleanName || profile?.displayName || 'Student').slice(0, 80),
          photoURL: firebaseUser.photoURL || '',
          bio: bio.trim().slice(0, 160),
          updatedAt: serverTimestamp(),
        });
        setUsername(cleanUsername);
      }
      setStatus('Settings saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#10152B] dark:text-white tracking-tight">
          Settings & Profile
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Manage your account, STUDYVERSE username for Group Chat, language, and appearance.
        </p>
      </div>

      {/* Account Card */}
      <section className="rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#7047EB] to-[#E83E8C] text-white flex items-center justify-center font-extrabold text-lg">
            {(profile?.displayName || 'S').charAt(0).toUpperCase()}
          </span>
          <div>
            <div className="text-base font-extrabold text-[#10152B] dark:text-white">
              {profile?.displayName || 'Student'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {profile?.isGuest ? 'Guest Session' : profile?.email} · {profile?.role || 'student'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:border-[#7047EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              Class / Grade Level
            </label>
            <select
              value={gradeLevel}
              onChange={(e) => setGradeLevel(Number(e.target.value))}
              className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:border-[#7047EB]"
            >
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((g) => (
                <option key={g} value={g}>
                  Class {g}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="pt-2 border-t border-[#E4E7F5] dark:border-[#222B52] space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[#7047EB] dark:text-[#C4B5FD] uppercase tracking-wider">
            <UserIcon className="w-3.5 h-3.5" />
            <span>Group Chat Public Handle</span>
          </div>
          {canSaveUsername ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  STUDYVERSE Username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. aarav_10"
                  className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:border-[#7047EB]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  Short Bio (optional)
                </label>
                <input
                  type="text"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Physics & coding enthusiast"
                  maxLength={160}
                  className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:border-[#7047EB]"
                />
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sign in with Google or Email to claim a public username for Group Chat and private messaging.
            </p>
          )}
        </div>

        {error && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
        {status && (
          <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" />
            {status}
          </div>
        )}

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#7047EB] via-[#E83E8C] to-[#FF914D] px-5 py-2.5 text-sm font-bold text-white shadow-md hover:brightness-110 disabled:opacity-50 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </section>

      {/* Preferences Card */}
      <section className="rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {theme === 'dark' ? (
              <Moon className="w-5 h-5 text-[#A78BFA]" />
            ) : (
              <Sun className="w-5 h-5 text-[#FF914D]" />
            )}
            <div>
              <div className="text-sm font-bold text-[#10152B] dark:text-white">Appearance</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Currently using {theme === 'dark' ? 'Dark' : 'Light'} mode
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-4 py-2 text-xs font-bold text-[#10152B] dark:text-white hover:border-[#7047EB] cursor-pointer"
          >
            Switch to {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>

        <div className="pt-4 border-t border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Globe className="w-5 h-5 text-[#19B8A6]" />
            <div>
              <div className="text-sm font-bold text-[#10152B] dark:text-white">Preferred Language</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Used across AI tutors, chatbot, and interface labels
              </div>
            </div>
          </div>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as LanguageCode)}
            className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs font-bold text-[#10152B] dark:text-white"
          >
            <option value="auto">Auto</option>
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="hinglish">Roman Hindi (Hinglish)</option>
            <option value="kn">Kannada</option>
          </select>
        </div>
      </section>

      {/* Credits & Quick Links */}
      <section className="rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-2xl bg-[#FF914D]/15 text-[#D96B27] dark:text-[#FDBA74] flex items-center justify-center">
            <Coins className="w-5 h-5" />
          </span>
          <div>
            <div className="text-sm font-bold text-[#10152B] dark:text-white tabular-nums">
              {creditSummary ? `${creditSummary.balance.toLocaleString()} Credits Available` : 'Credits Loading'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {profile?.isGuest
                ? 'Guest pool · 50 starting credits (2 credits per question)'
                : 'Registered account · 500 welcome credits (2 credits per question)'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setRoute('gamification')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] px-3.5 py-2 text-xs font-bold text-[#10152B] dark:text-white hover:border-[#7047EB] cursor-pointer"
          >
            <Award className="w-3.5 h-3.5" />
            Achievements
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 px-3.5 py-2 text-xs font-bold hover:bg-rose-500/20 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </section>
    </div>
  );
};
