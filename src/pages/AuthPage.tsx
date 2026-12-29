import React, { useState } from 'react';
import { ArrowLeft, Mail, Lock, User as UserIcon, CheckCircle2, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { isFirebaseConfigured } from '../lib/firebase';
import { StudyverseLogo } from '../components/Brand';
import type { UserRole } from '../types/studyverse';

type AuthMode = 'login' | 'register' | 'reset';

function friendlyAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('auth/operation-not-allowed')) {
    return 'Email/Password sign-in is not yet enabled in your Firebase Console. Use Google Sign-In or Continue as Guest, or enable Email/Password under Authentication > Sign-in method.';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in window was closed before finishing.';
  }
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
    return 'Incorrect email or password. Please try again or reset your password.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Password should be at least 6 characters long.';
  }
  if (msg.includes('auth/unauthorized-domain')) {
    return 'This preview domain is not yet allowlisted in Firebase Authentication > Settings > Authorized domains.';
  }
  return msg.replace(/^Firebase:\s*/i, '').trim() || 'Authentication failed. Please try again.';
}

export const AuthPage: React.FC = () => {
  const { setRoute, signInWithGoogle, signInWithEmail, registerWithEmail, resetPassword, continueAsGuest } = useApp();
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('student');
  const [gradeLevel, setGradeLevel] = useState<number>(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
      } else if (mode === 'register') {
        if (!name.trim()) {
          throw new Error('Please enter your full name.');
        }
        await registerWithEmail(name, email, password, role, gradeLevel);
      } else {
        await resetPassword(email);
        setNotice('Password reset link sent. Please check your inbox.');
      }
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await signInWithGoogle(role, gradeLevel);
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F5F6FC] dark:bg-[#0B0F21]">
      {/* Brand Side Panel */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-[#10152B] text-white p-12 flex-col justify-between">
        <div className="absolute inset-0 opacity-30 bg-[radial-gradient(circle_at_20%_20%,#7047EB,transparent_50%),radial-gradient(circle_at_80%_75%,#E83E8C,transparent_45%),radial-gradient(circle_at_60%_30%,#3978F6,transparent_40%)]" />
        <div className="relative z-10">
          <button onClick={() => setRoute('landing')} className="cursor-pointer">
            <StudyverseLogo iconSize={38} showTagline className="[&_span.font-display]:text-white" />
          </button>
        </div>

        <div className="relative z-10 max-w-md">
          <h2 className="text-4xl font-extrabold leading-tight tracking-tight">
            One account for every subject, quiz, and goal.
          </h2>
          <p className="mt-4 text-slate-300 text-base leading-relaxed">
            Sync your flashcards, mock exams, study streaks, handwritten note extractions, and teacher assignments seamlessly across devices.
          </p>
          <div className="mt-8 space-y-3 text-sm text-slate-200">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#19B8A6] shrink-0" />
              <span>Personalized for Class 1 through Class 12</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#FF914D] shrink-0" />
              <span>English, Hindi, and Kannada explanations</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#E83E8C] shrink-0" />
              <span>Offline-cached notes and flashcards</span>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          © {new Date().getFullYear()} STUDYVERSE · Secure Firebase Authentication
        </div>
      </div>

      {/* Form Side */}
      <div className="flex-1 flex flex-col justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md mx-auto">
          <button
            onClick={() => setRoute('landing')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-[#10152B] dark:hover:text-white mb-6 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to home
          </button>

          <div className="lg:hidden mb-6">
            <StudyverseLogo iconSize={34} showTagline />
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 sm:p-8 shadow-sm">
            <h1 className="text-2xl font-extrabold text-[#10152B] dark:text-white">
              {mode === 'login' ? 'Sign in to STUDYVERSE' : mode === 'register' ? 'Create your account' : 'Reset your password'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              {mode === 'login'
                ? 'Continue your study streak and saved progress.'
                : mode === 'register'
                ? 'Choose your role and class level to personalize your tools.'
                : 'Enter your email address and we will send a reset link.'}
            </p>

            {!isFirebaseConfigured && (
              <div className="mt-4 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Firebase credentials are missing. Cloud authentication is disabled until configured; you can still use Guest Mode locally.</span>
              </div>
            )}

            {/* Segmented Login / Register Switch */}
            {mode !== 'reset' && (
              <div className="mt-5 grid grid-cols-2 p-1 rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21]">
                <button
                  type="button"
                  onClick={() => { setMode('login'); setError(''); setNotice(''); }}
                  className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                    mode === 'login'
                      ? 'bg-white dark:bg-[#1C244A] text-[#10152B] dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('register'); setError(''); setNotice(''); }}
                  className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white dark:bg-[#1C244A] text-[#10152B] dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Register
                </button>
              </div>
            )}

            {mode !== 'reset' && (
              <>
                <button
                  type="button"
                  disabled={busy || !isFirebaseConfigured}
                  onClick={handleGoogle}
                  className="mt-5 w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#0B0F21] px-4 py-2.5 text-sm font-semibold text-[#10152B] dark:text-white hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50 transition cursor-pointer"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A11 11 0 0 0 1 12c0 1.77.43 3.45 1.18 4.93l3.66-2.84Z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z" />
                  </svg>
                  Continue with Google
                </button>
                <p className="mt-1.5 text-center text-[11px] font-semibold text-[#7047EB] dark:text-[#C4B5FD]">
                  Includes 500 credits on new Google sign-in
                </p>
              </>
            )}

            {mode !== 'reset' && (
              <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                <span className="h-px flex-1 bg-[#E4E7F5] dark:bg-[#222B52]" />
                <span>or with email</span>
                <span className="h-px flex-1 bg-[#E4E7F5] dark:bg-[#222B52]" />
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Full Name</label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] pl-10 pr-3.5 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@example.com"
                    className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] pl-10 pr-3.5 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                    required
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Password</label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => { setMode('reset'); setError(''); setNotice(''); }}
                        className="text-xs font-semibold text-[#7047EB] dark:text-[#A78BFA] hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      minLength={6}
                      className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] pl-10 pr-3.5 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                      required
                    />
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Role</label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                      className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                    >
                      <option value="student">Student</option>
                      <option value="teacher">Teacher</option>
                      <option value="parent">Parent</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Class</label>
                    <select
                      value={gradeLevel}
                      onChange={(e) => setGradeLevel(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB]"
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((g) => (
                        <option key={g} value={g}>Class {g}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}
              {notice && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                  {notice}
                </div>
              )}

              <button
                type="submit"
                disabled={busy || !isFirebaseConfigured}
                className="w-full rounded-xl py-2.5 text-sm font-semibold text-white sv-gradient-bg hover:opacity-95 disabled:opacity-50 transition cursor-pointer"
              >
                {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Send Reset Email'}
              </button>
            </form>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); setNotice(''); }}
                className="mt-4 w-full text-center text-xs font-semibold text-[#7047EB] dark:text-[#A78BFA] hover:underline cursor-pointer"
              >
                Return to sign in
              </button>
            )}

            <div className="mt-6 pt-5 border-t border-[#E4E7F5] dark:border-[#222B52]">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError('');
                  setNotice('');
                  setBusy(true);
                  void continueAsGuest(name || 'Guest Learner', gradeLevel, role)
                    .catch((err) => setError(err instanceof Error ? err.message : 'Guest access is unavailable right now.'))
                    .finally(() => setBusy(false));
                }}
                className="w-full rounded-xl py-3 text-sm font-bold text-white sv-guest-btn hover:opacity-95 disabled:opacity-50 shadow-md transition cursor-pointer"
              >
                {busy ? 'Checking Guest Slot...' : 'Continue as Guest (Single Slot)'}
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
                Includes all features &amp; 50 guest credits (2 credits per question) · resets after 12h only when balance reaches 0.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
