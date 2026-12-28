import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  makeSafeId,
  OperationType,
} from '../lib/firebase';
import { apiGet, apiPost, getStoredGuestToken, setStoredGuestToken } from '../lib/api';
import { I18N } from '../data/catalog';
import type {
  AppRoute,
  FlashcardItem,
  LanguageCode,
  PendingSyncItem,
  QuizResultItem,
  ReminderItem,
  SavedNoteItem,
  StudyTaskItem,
  ThemeMode,
  UserProfile,
  UserRole,
} from '../types/studyverse';

const STORAGE_KEYS = {
  theme: 'sv_theme',
  lang: 'sv_lang',
  guestMode: 'sv_guest_mode',
  profile: 'sv_cached_profile',
  flashcards: 'sv_cached_flashcards',
  tasks: 'sv_cached_tasks',
  quizResults: 'sv_cached_quiz_results',
  notes: 'sv_cached_notes',
  reminders: 'sv_cached_reminders',
  bookmarks: 'sv_cached_bookmarks',
  syncQueue: 'sv_pending_sync_queue',
  studyDates: 'sv_study_dates',
};

function toLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function todayKey(): string {
  return toLocalDateKey(new Date());
}

function addLocalStudyDate(dateKey: string): void {
  const existing = readLocal<string[]>(STORAGE_KEYS.studyDates, []);
  if (!existing.includes(dateKey)) {
    const next = [...existing, dateKey].sort().slice(-400);
    writeLocal(STORAGE_KEYS.studyDates, next);
  }
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota exceeded or unavailable
  }
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function makeDefaultGuestProfile(): UserProfile {
  return {
    uid: 'guest_local',
    displayName: 'Guest Learner',
    email: '',
    role: 'student',
    gradeLevel: 10,
    preferredLanguage: readLocal<LanguageCode>(STORAGE_KEYS.lang, 'auto'),
    theme: readLocal<ThemeMode>(STORAGE_KEYS.theme, 'light'),
    lessonsCompleted: 0,
    totalStudyMinutes: 0,
    totalCorrect: 0,
    totalAttempted: 0,
    streakDays: 0,
    longestStreak: 0,
    lastStudyDate: '',
    isGuest: true,
  };
}

interface AppContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  isServerAdmin: boolean;
  route: AppRoute;
  setRoute: (r: AppRoute) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: string) => string;
  // Data
  flashcards: FlashcardItem[];
  tasks: StudyTaskItem[];
  quizResults: QuizResultItem[];
  notes: SavedNoteItem[];
  reminders: ReminderItem[];
  bookmarkedFormulas: string[];
  pendingSync: PendingSyncItem[];
  syncing: boolean;
  // Auth actions
  signInWithGoogle: (role?: UserRole, gradeLevel?: number) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string, role: UserRole, gradeLevel: number) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  continueAsGuest: (name?: string, gradeLevel?: number, role?: UserRole, initialRoute?: AppRoute) => Promise<void>;
  logout: () => Promise<void>;
  // Credits
  creditSummary: CreditSummary | null;
  refreshCredits: () => Promise<void>;
  // Profile updates
  updateGradeLevel: (grade: number) => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  // Data mutations
  saveFlashcard: (card: Omit<FlashcardItem, 'id' | 'ownerId' | 'createdAtMs'>) => Promise<void>;
  updateFlashcard: (id: string, patch: Partial<Pick<FlashcardItem, 'front' | 'back' | 'deck' | 'subject' | 'mastered' | 'reviewCount'>>) => Promise<void>;
  deleteFlashcard: (id: string) => Promise<void>;
  saveTask: (task: Omit<StudyTaskItem, 'id' | 'ownerId' | 'createdAtMs'>) => Promise<void>;
  updateTask: (id: string, patch: Partial<Pick<StudyTaskItem, 'title' | 'subject' | 'dueDate' | 'startTime' | 'durationMinutes' | 'priority' | 'completed'>>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  recordQuizResult: (result: Omit<QuizResultItem, 'id' | 'ownerId' | 'createdAtMs'>) => Promise<void>;
  recordStudyActivity: (minutes?: number, lessonsDelta?: number) => Promise<void>;
  saveNote: (note: Omit<SavedNoteItem, 'id' | 'ownerId' | 'createdAtMs'>) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  saveReminder: (rem: Omit<ReminderItem, 'id' | 'ownerId' | 'createdAtMs'>) => Promise<void>;
  toggleReminder: (id: string, completed: boolean) => Promise<void>;
  deleteReminder: (id: string) => Promise<void>;
  toggleFormulaBookmark: (formulaId: string) => Promise<void>;
  syncNow: () => Promise<number>;
}

export interface CreditTransaction {
  id: string;
  idempotencyKey: string;
  userId: string;
  type: string;
  amount: number;
  balanceAfter: number;
  featureKey: string;
  status: 'completed' | 'reserved' | 'refunded';
  actorUid: string;
  note: string;
  createdAt: number;
}

export interface CreditSummary {
  isGuest: boolean;
  balance: number;
  totalDistributed: number;
  totalConsumed: number;
  usageByFeature: Record<string, number>;
  usageCountByFeature?: Record<string, number>;
  recentTransactions: CreditTransaction[];
  featureCosts: Record<string, number>;
  featureLabels: Record<string, string>;
  allowedFeatures?: string[];
  featureLimits?: Record<string, number>;
  lastResetAt?: number;
  nextResetEligibleAt?: number;
  resetIntervalHours?: number;
  remainingMs?: number;
  resetReason?: string;
  serverNowMs: number;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isServerAdmin, setIsServerAdmin] = useState(false);
  const [route, setRoute] = useState<AppRoute>('landing');

  const [theme, setThemeState] = useState<ThemeMode>(() => readLocal<ThemeMode>(STORAGE_KEYS.theme, 'light'));
  const [language, setLanguageState] = useState<LanguageCode>(() => readLocal<LanguageCode>(STORAGE_KEYS.lang, 'auto'));

  const [flashcards, setFlashcards] = useState<FlashcardItem[]>(() => readLocal<FlashcardItem[]>(STORAGE_KEYS.flashcards, []));
  const [tasks, setTasks] = useState<StudyTaskItem[]>(() => readLocal<StudyTaskItem[]>(STORAGE_KEYS.tasks, []));
  const [quizResults, setQuizResults] = useState<QuizResultItem[]>(() => readLocal<QuizResultItem[]>(STORAGE_KEYS.quizResults, []));
  const [notes, setNotes] = useState<SavedNoteItem[]>(() => readLocal<SavedNoteItem[]>(STORAGE_KEYS.notes, []));
  const [reminders, setReminders] = useState<ReminderItem[]>(() => readLocal<ReminderItem[]>(STORAGE_KEYS.reminders, []));
  const [bookmarkedFormulas, setBookmarkedFormulas] = useState<string[]>(() => readLocal<string[]>(STORAGE_KEYS.bookmarks, []));
  const [pendingSync, setPendingSync] = useState<PendingSyncItem[]>(() => readLocal<PendingSyncItem[]>(STORAGE_KEYS.syncQueue, []));
  const [syncing, setSyncing] = useState(false);
  const [creditSummary, setCreditSummary] = useState<CreditSummary | null>(null);

  const refreshCredits = useCallback(async () => {
    try {
      const data = await apiGet<CreditSummary>('/api/credits/me');
      setCreditSummary(data);
    } catch {
      // User not signed in or guest token no longer active
    }
  }, []);

  // Re-sync live credit balance after any AI operation or admin adjustment
  useEffect(() => {
    const handler = () => {
      void refreshCredits();
    };
    window.addEventListener('sv:credits-updated', handler);
    return () => window.removeEventListener('sv:credits-updated', handler);
  }, [refreshCredits]);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    writeLocal(STORAGE_KEYS.theme, theme);
  }, [theme]);

  useEffect(() => {
    writeLocal(STORAGE_KEYS.lang, language);
  }, [language]);

  // Cache data for Offline Mode
  useEffect(() => writeLocal(STORAGE_KEYS.flashcards, flashcards), [flashcards]);
  useEffect(() => writeLocal(STORAGE_KEYS.tasks, tasks), [tasks]);
  useEffect(() => writeLocal(STORAGE_KEYS.quizResults, quizResults), [quizResults]);
  useEffect(() => writeLocal(STORAGE_KEYS.notes, notes), [notes]);
  useEffect(() => writeLocal(STORAGE_KEYS.reminders, reminders), [reminders]);
  useEffect(() => writeLocal(STORAGE_KEYS.bookmarks, bookmarkedFormulas), [bookmarkedFormulas]);
  useEffect(() => writeLocal(STORAGE_KEYS.syncQueue, pendingSync), [pendingSync]);
  useEffect(() => {
    if (profile) writeLocal(STORAGE_KEYS.profile, profile);
  }, [profile]);

  const queueSync = useCallback((item: PendingSyncItem) => {
    setPendingSync((prev) => [...prev, item]);
  }, []);

  // Load user collections from Firestore
  const loadUserCollections = useCallback(async (uid: string) => {
    try {
      const [fcSnap, taskSnap, qrSnap, noteSnap, remSnap, bmSnap] = await Promise.all([
        getDocs(query(collection(db, 'users', uid, 'flashcards'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'users', uid, 'tasks'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'users', uid, 'quizResults'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'users', uid, 'notes'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'users', uid, 'reminders'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'users', uid, 'bookmarks'), limit(100))),
      ]);

      setFlashcards(
        fcSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId),
            deck: String(data.deck),
            subject: String(data.subject),
            front: String(data.front),
            back: String(data.back),
            mastered: Boolean(data.mastered),
            reviewCount: Number(data.reviewCount) || 0,
            createdAtMs: toMs(data.createdAt),
          };
        })
      );
      setTasks(
        taskSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId),
            title: String(data.title),
            subject: String(data.subject),
            dueDate: String(data.dueDate),
            startTime: String(data.startTime || '16:00'),
            durationMinutes: Number(data.durationMinutes) || 30,
            priority: (data.priority as StudyTaskItem['priority']) || 'medium',
            completed: Boolean(data.completed),
            createdAtMs: toMs(data.createdAt),
          };
        })
      );
      setQuizResults(
        qrSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId),
            source: (data.source as QuizResultItem['source']) || 'notes-quiz',
            title: String(data.title),
            subject: String(data.subject),
            correctCount: Number(data.correctCount) || 0,
            totalQuestions: Number(data.totalQuestions) || 1,
            accuracyPercent: Number(data.accuracyPercent) || 0,
            durationSeconds: Number(data.durationSeconds) || 0,
            createdAtMs: toMs(data.createdAt),
          };
        })
      );
      setNotes(
        noteSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId),
            title: String(data.title),
            subject: String(data.subject),
            source: (data.source as SavedNoteItem['source']) || 'manual',
            content: String(data.content),
            createdAtMs: toMs(data.createdAt),
          };
        })
      );
      setReminders(
        remSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId),
            title: String(data.title),
            subject: String(data.subject),
            scheduledAt: String(data.scheduledAt),
            repeatDaily: Boolean(data.repeatDaily),
            completed: Boolean(data.completed),
            createdAtMs: toMs(data.createdAt),
          };
        })
      );
      setBookmarkedFormulas(bmSnap.docs.map((d) => String(d.data().formulaId || d.id)));
    } catch (err) {
      console.warn('Could not refresh Firestore collections (offline or rules):', err instanceof Error ? err.message : String(err));
    }
  }, []);

  const ensureProfileDocument = useCallback(
    async (user: User, preferredRole?: UserRole, preferredGrade?: number): Promise<UserProfile> => {
      const ref = doc(db, 'users', user.uid);
      const cached = readLocal<UserProfile | null>(STORAGE_KEYS.profile, null);
      const safeRole: UserRole = preferredRole && ['student', 'teacher', 'parent'].includes(preferredRole) ? preferredRole : (cached?.uid === user.uid ? cached.role : 'student');
      const safeGrade = Math.min(12, Math.max(1, Number(preferredGrade) || (cached?.uid === user.uid ? cached.gradeLevel : 10)));
      const fallbackProfile: UserProfile =
        cached && cached.uid === user.uid
          ? cached
          : {
              uid: user.uid,
              displayName: (user.displayName || user.email?.split('@')[0] || 'Student').slice(0, 100),
              email: (user.email || '').slice(0, 160),
              role: safeRole,
              gradeLevel: safeGrade,
              preferredLanguage: readLocal<LanguageCode>(STORAGE_KEYS.lang, 'auto'),
              theme: readLocal<ThemeMode>(STORAGE_KEYS.theme, 'light'),
              lessonsCompleted: 0,
              totalStudyMinutes: 0,
              totalCorrect: 0,
              totalAttempted: 0,
              streakDays: 0,
              longestStreak: 0,
              lastStudyDate: '',
            };

      let snap;
      try {
        snap = await getDoc(ref);
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === 'unavailable' || !navigator.onLine) {
          console.warn('Firestore unavailable; using cached/local profile until connection returns.');
          return fallbackProfile;
        }
        throw err;
      }

      if (snap.exists()) {
        const d = snap.data();
        return {
          uid: user.uid,
          displayName: String(d.displayName || user.displayName || 'Student'),
          email: String(d.email || user.email || ''),
          role: (d.role as UserRole) || 'student',
          gradeLevel: Number(d.gradeLevel) || 10,
          preferredLanguage: (d.preferredLanguage as LanguageCode) || 'auto',
          theme: (d.theme as ThemeMode) || 'light',
          lessonsCompleted: Number(d.lessonsCompleted) || 0,
          totalStudyMinutes: Number(d.totalStudyMinutes) || 0,
          totalCorrect: Number(d.totalCorrect) || 0,
          totalAttempted: Number(d.totalAttempted) || 0,
          streakDays: Number(d.streakDays) || 0,
          longestStreak: Number(d.longestStreak) || 0,
          lastStudyDate: String(d.lastStudyDate || ''),
        };
      }
      const newProfile: UserProfile = {
        uid: user.uid,
        displayName: (user.displayName || user.email?.split('@')[0] || 'Student').slice(0, 100),
        email: (user.email || '').slice(0, 160),
        role: safeRole,
        gradeLevel: safeGrade,
        preferredLanguage: readLocal<LanguageCode>(STORAGE_KEYS.lang, 'auto'),
        theme: readLocal<ThemeMode>(STORAGE_KEYS.theme, 'light'),
        lessonsCompleted: 0,
        totalStudyMinutes: 0,
        totalCorrect: 0,
        totalAttempted: 0,
        streakDays: 0,
        longestStreak: 0,
        lastStudyDate: '',
      };
      try {
        await setDoc(ref, {
          uid: newProfile.uid,
          displayName: newProfile.displayName,
          email: newProfile.email,
          role: newProfile.role,
          gradeLevel: newProfile.gradeLevel,
          preferredLanguage: newProfile.preferredLanguage,
          theme: newProfile.theme,
          lessonsCompleted: 0,
          totalStudyMinutes: 0,
          totalCorrect: 0,
          totalAttempted: 0,
          streakDays: 0,
          longestStreak: 0,
          lastStudyDate: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === 'unavailable' || !navigator.onLine) {
          console.warn('Firestore unavailable while creating profile; continuing with local profile.');
          return newProfile;
        }
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}`);
      }
      return newProfile;
    },
    []
  );

  // Auth state listener
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }

    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        writeLocal(STORAGE_KEYS.guestMode, false);
        try {
          const prof = await ensureProfileDocument(user);
          setProfile(prof);
          setLanguageState(prof.preferredLanguage);
          setThemeState(prof.theme);
          await loadUserCollections(user.uid);
          // Sync registered user into server-authoritative credit store (grants signup credits ONCE)
          try {
            await apiPost('/api/users/sync-profile', {
              displayName: prof.displayName,
              role: prof.role,
              gradeLevel: prof.gradeLevel,
            });
            await refreshCredits();
          } catch {
            // Non-blocking if backend temporarily unavailable
          }
          // Server-side admin check
          try {
            const roleData = await apiGet<{ isServerAdmin: boolean }>('/api/auth/role');
            setIsServerAdmin(Boolean(roleData.isServerAdmin));
          } catch {
            setIsServerAdmin(false);
          }
          setRoute((prev) => (prev === 'auth' ? (prof.role === 'teacher' ? 'teacher-dashboard' : prof.role === 'parent' ? 'parent-reports' : 'dashboard') : prev));
        } catch (err) {
          console.error('Error hydrating profile:', err);
        }
      } else {
        setIsServerAdmin(false);
        const guestFlag = readLocal<boolean>(STORAGE_KEYS.guestMode, false);
        const guestToken = getStoredGuestToken();
        if (guestFlag && guestToken) {
          const cached = readLocal<UserProfile | null>(STORAGE_KEYS.profile, null);
          setProfile(cached || makeDefaultGuestProfile());
          // Verify guest slot is still valid on the server
          try {
            await refreshCredits();
          } catch {
            // handled
          }
        } else {
          writeLocal(STORAGE_KEYS.guestMode, false);
          setCreditSummary(null);
          setProfile(null);
        }
      }
      setAuthReady(true);
    });

    return () => unsub();
  }, [ensureProfileDocument, loadUserCollections, refreshCredits]);

  const syncNow = useCallback(async (): Promise<number> => {
    if (!firebaseUser || !navigator.onLine || pendingSync.length === 0) return 0;
    setSyncing(true);
    let syncedCount = 0;
    const remaining: PendingSyncItem[] = [];
    for (const item of pendingSync) {
      try {
        const target = doc(db, 'users', firebaseUser.uid, item.collection, item.id);
        if (item.action === 'delete') {
          await deleteDoc(target);
        } else {
          await setDoc(target, { ...item.payload, ownerId: firebaseUser.uid, createdAt: serverTimestamp(), ...(item.collection !== 'quizResults' && item.collection !== 'reminders' && item.collection !== 'bookmarks' ? { updatedAt: serverTimestamp() } : {}) });
        }
        syncedCount++;
      } catch {
        remaining.push(item);
      }
    }
    setPendingSync(remaining);
    setSyncing(false);
    return syncedCount;
  }, [firebaseUser, pendingSync]);

  useEffect(() => {
    const onOnline = () => {
      void syncNow();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [syncNow]);

  const t = useCallback((key: string) => I18N[language]?.[key] || I18N.en?.[key] || key, [language]);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      setProfile((p) => (p ? { ...p, theme: next } : p));
      if (firebaseUser) {
        void updateDoc(doc(db, 'users', firebaseUser.uid), { theme: next, updatedAt: serverTimestamp() }).catch(() => {});
      }
      return next;
    });
  }, [firebaseUser]);

  const setLanguage = useCallback(
    (lang: LanguageCode) => {
      setLanguageState(lang);
      setProfile((p) => (p ? { ...p, preferredLanguage: lang } : p));
      if (firebaseUser) {
        void updateDoc(doc(db, 'users', firebaseUser.uid), { preferredLanguage: lang, updatedAt: serverTimestamp() }).catch(() => {});
      }
    },
    [firebaseUser]
  );

  // Auth methods
  const signInWithGoogle = useCallback(
    async (role: UserRole = 'student', gradeLevel = 10) => {
      if (!isFirebaseConfigured) {
        throw new Error('Firebase credentials are not configured. Please complete Firebase setup first.');
      }
      const res = await signInWithPopup(auth, googleProvider);
      const prof = await ensureProfileDocument(res.user, role, gradeLevel);
      setProfile(prof);
      await loadUserCollections(res.user.uid);
      setRoute(prof.role === 'teacher' ? 'teacher-dashboard' : prof.role === 'parent' ? 'parent-reports' : 'dashboard');
    },
    [ensureProfileDocument, loadUserCollections]
  );

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!isFirebaseConfigured) {
      throw new Error('Firebase credentials are not configured.');
    }
    const res = await signInWithEmailAndPassword(auth, email.trim(), password);
    const prof = await ensureProfileDocument(res.user);
    setProfile(prof);
    await loadUserCollections(res.user.uid);
    setRoute(prof.role === 'teacher' ? 'teacher-dashboard' : prof.role === 'parent' ? 'parent-reports' : 'dashboard');
  }, [ensureProfileDocument, loadUserCollections]);

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string, role: UserRole, gradeLevel: number) => {
      if (!isFirebaseConfigured) {
        throw new Error('Firebase credentials are not configured.');
      }
      const res = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) {
        await updateProfile(res.user, { displayName: name.trim().slice(0, 100) });
      }
      const prof = await ensureProfileDocument(res.user, role, gradeLevel);
      setProfile(prof);
      await loadUserCollections(res.user.uid);
      setRoute(role === 'teacher' ? 'teacher-dashboard' : role === 'parent' ? 'parent-reports' : 'dashboard');
    },
    [ensureProfileDocument, loadUserCollections]
  );

  const resetPassword = useCallback(async (email: string) => {
    if (!isFirebaseConfigured) {
      throw new Error('Firebase credentials are not configured.');
    }
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const continueAsGuest = useCallback(async (name?: string, gradeLevel = 10, role: UserRole = 'student', initialRoute?: AppRoute) => {
    const existingToken = getStoredGuestToken();
    const res = await apiPost<{
      sessionToken: string;
      guest: { displayName: string; balance: number };
    }>('/api/guest/session', {
      existingSessionToken: existingToken || undefined,
      displayName: name?.trim() || 'Guest Learner',
    });
    setStoredGuestToken(res.sessionToken);
    writeLocal(STORAGE_KEYS.guestMode, true);
    const guestProfile: UserProfile = {
      ...makeDefaultGuestProfile(),
      uid: 'guest_singleton',
      displayName: res.guest.displayName || name?.trim() || 'Guest Learner',
      gradeLevel,
      role,
    };
    setProfile(guestProfile);
    setIsServerAdmin(false);
    await refreshCredits();
    setRoute(initialRoute || (role === 'teacher' ? 'teacher-dashboard' : role === 'parent' ? 'parent-reports' : 'dashboard'));
  }, [refreshCredits]);

  const logout = useCallback(async () => {
    const guestToken = getStoredGuestToken();
    if (guestToken && !firebaseUser) {
      try {
        await apiPost('/api/guest/release', { sessionToken: guestToken });
      } catch {
        // ignore release errors on logout
      }
      setStoredGuestToken(null);
    }
    writeLocal(STORAGE_KEYS.guestMode, false);
    if (firebaseUser) {
      await signOut(auth);
    }
    setCreditSummary(null);
    setProfile(null);
    setIsServerAdmin(false);
    setRoute('landing');
  }, [firebaseUser]);

  const updateGradeLevel = useCallback(
    async (grade: number) => {
      const clamped = Math.min(12, Math.max(1, Math.round(grade)));
      setProfile((p) => (p ? { ...p, gradeLevel: clamped } : p));
      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid), { gradeLevel: clamped, updatedAt: serverTimestamp() });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
        }
      }
    },
    [firebaseUser]
  );

  const updateDisplayName = useCallback(
    async (name: string) => {
      const clean = name.trim().slice(0, 100);
      if (!clean) return;
      setProfile((p) => (p ? { ...p, displayName: clean } : p));
      if (firebaseUser) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid), { displayName: clean, updatedAt: serverTimestamp() });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
        }
      }
    },
    [firebaseUser]
  );

  const computeNextStreak = useCallback((curr: UserProfile) => {
    const today = todayKey();
    if (curr.lastStudyDate === today) {
      return { streakDays: curr.streakDays, longestStreak: curr.longestStreak, lastStudyDate: today };
    }
    const yDate = new Date();
    yDate.setDate(yDate.getDate() - 1);
    const yesterday = toLocalDateKey(yDate);
    const nextStreak = curr.lastStudyDate === yesterday ? curr.streakDays + 1 : 1;
    return {
      streakDays: nextStreak,
      longestStreak: Math.max(curr.longestStreak, nextStreak),
      lastStudyDate: today,
    };
  }, []);

  const recordStudyActivity = useCallback(
    async (minutes = 10, lessonsDelta = 1) => {
      addLocalStudyDate(todayKey());
      let updated: UserProfile | null = null;
      setProfile((curr) => {
        if (!curr) return curr;
        const streak = computeNextStreak(curr);
        updated = {
          ...curr,
          lessonsCompleted: curr.lessonsCompleted + lessonsDelta,
          totalStudyMinutes: curr.totalStudyMinutes + minutes,
          ...streak,
        };
        return updated;
      });
      if (firebaseUser && updated && navigator.onLine) {
        const u = updated as UserProfile;
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          lessonsCompleted: u.lessonsCompleted,
          totalStudyMinutes: u.totalStudyMinutes,
          streakDays: u.streakDays,
          longestStreak: u.longestStreak,
          lastStudyDate: u.lastStudyDate,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [computeNextStreak, firebaseUser]
  );

  // Flashcards CRUD
  const saveFlashcard = useCallback(
    async (card: Omit<FlashcardItem, 'id' | 'ownerId' | 'createdAtMs'>) => {
      const id = makeSafeId('fc');
      const ownerId = firebaseUser?.uid || 'guest_local';
      const item: FlashcardItem = { ...card, id, ownerId, createdAtMs: Date.now() };
      setFlashcards((prev) => [item, ...prev]);
      if (firebaseUser) {
        const payload = {
          ownerId: firebaseUser.uid,
          deck: card.deck.slice(0, 80),
          subject: card.subject.slice(0, 60),
          front: card.front.slice(0, 600),
          back: card.back.slice(0, 1200),
          mastered: Boolean(card.mastered),
          reviewCount: Number(card.reviewCount) || 0,
        };
        if (!navigator.onLine) {
          queueSync({ id, collection: 'flashcards', action: 'upsert', payload, createdAtMs: Date.now() });
          return;
        }
        try {
          await setDoc(doc(db, 'users', firebaseUser.uid, 'flashcards', id), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/flashcards/${id}`);
        }
      }
    },
    [firebaseUser, queueSync]
  );

  const updateFlashcard = useCallback(
    async (id: string, patch: Partial<Pick<FlashcardItem, 'front' | 'back' | 'deck' | 'subject' | 'mastered' | 'reviewCount'>>) => {
      setFlashcards((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
      if (firebaseUser && navigator.onLine) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid, 'flashcards', id), {
            ...patch,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/flashcards/${id}`);
        }
      }
    },
    [firebaseUser]
  );

  const deleteFlashcard = useCallback(
    async (id: string) => {
      setFlashcards((prev) => prev.filter((c) => c.id !== id));
      if (firebaseUser) {
        if (!navigator.onLine) {
          queueSync({ id, collection: 'flashcards', action: 'delete', payload: {}, createdAtMs: Date.now() });
          return;
        }
        try {
          await deleteDoc(doc(db, 'users', firebaseUser.uid, 'flashcards', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/flashcards/${id}`);
        }
      }
    },
    [firebaseUser, queueSync]
  );

  // Tasks CRUD
  const saveTask = useCallback(
    async (task: Omit<StudyTaskItem, 'id' | 'ownerId' | 'createdAtMs'>) => {
      const id = makeSafeId('task');
      const ownerId = firebaseUser?.uid || 'guest_local';
      const item: StudyTaskItem = { ...task, id, ownerId, createdAtMs: Date.now() };
      setTasks((prev) => [item, ...prev]);
      if (firebaseUser) {
        const payload = {
          ownerId: firebaseUser.uid,
          title: task.title.slice(0, 140),
          subject: task.subject.slice(0, 60),
          dueDate: task.dueDate.slice(0, 20),
          startTime: (task.startTime || '16:00').slice(0, 12),
          durationMinutes: Math.min(600, Math.max(5, Number(task.durationMinutes) || 30)),
          priority: task.priority,
          completed: Boolean(task.completed),
        };
        if (!navigator.onLine) {
          queueSync({ id, collection: 'tasks', action: 'upsert', payload, createdAtMs: Date.now() });
          return;
        }
        try {
          await setDoc(doc(db, 'users', firebaseUser.uid, 'tasks', id), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/tasks/${id}`);
        }
      }
    },
    [firebaseUser, queueSync]
  );

  const updateTask = useCallback(
    async (id: string, patch: Partial<Pick<StudyTaskItem, 'title' | 'subject' | 'dueDate' | 'startTime' | 'durationMinutes' | 'priority' | 'completed'>>) => {
      setTasks((prev) => prev.map((tk) => (tk.id === id ? { ...tk, ...patch } : tk)));
      if (firebaseUser && navigator.onLine) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid, 'tasks', id), {
            ...patch,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/tasks/${id}`);
        }
      }
    },
    [firebaseUser]
  );

  const deleteTask = useCallback(
    async (id: string) => {
      setTasks((prev) => prev.filter((tk) => tk.id !== id));
      if (firebaseUser) {
        if (!navigator.onLine) {
          queueSync({ id, collection: 'tasks', action: 'delete', payload: {}, createdAtMs: Date.now() });
          return;
        }
        try {
          await deleteDoc(doc(db, 'users', firebaseUser.uid, 'tasks', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/tasks/${id}`);
        }
      }
    },
    [firebaseUser, queueSync]
  );

  // Quiz Results & Profile Stats
  const recordQuizResult = useCallback(
    async (result: Omit<QuizResultItem, 'id' | 'ownerId' | 'createdAtMs'>) => {
      const id = makeSafeId('qr');
      const ownerId = firebaseUser?.uid || 'guest_local';
      const item: QuizResultItem = { ...result, id, ownerId, createdAtMs: Date.now() };
      setQuizResults((prev) => [item, ...prev]);
      addLocalStudyDate(todayKey());

      let nextProfile: UserProfile | null = null;
      setProfile((curr) => {
        if (!curr) return curr;
        const streak = computeNextStreak(curr);
        nextProfile = {
          ...curr,
          lessonsCompleted: curr.lessonsCompleted + 1,
          totalStudyMinutes: curr.totalStudyMinutes + Math.max(2, Math.round(result.durationSeconds / 60)),
          totalCorrect: curr.totalCorrect + result.correctCount,
          totalAttempted: curr.totalAttempted + result.totalQuestions,
          ...streak,
        };
        return nextProfile;
      });

      if (firebaseUser) {
        const payload = {
          ownerId: firebaseUser.uid,
          source: result.source,
          title: result.title.slice(0, 140),
          subject: result.subject.slice(0, 60),
          correctCount: Math.max(0, Math.round(result.correctCount)),
          totalQuestions: Math.max(1, Math.round(result.totalQuestions)),
          accuracyPercent: Math.min(100, Math.max(0, Math.round(result.accuracyPercent))),
          durationSeconds: Math.max(0, Math.round(result.durationSeconds)),
        };
        if (!navigator.onLine) {
          queueSync({ id, collection: 'quizResults', action: 'upsert', payload, createdAtMs: Date.now() });
          return;
        }
        try {
          await setDoc(doc(db, 'users', firebaseUser.uid, 'quizResults', id), {
            ...payload,
            createdAt: serverTimestamp(),
          });
          if (nextProfile) {
            const p = nextProfile as UserProfile;
            await updateDoc(doc(db, 'users', firebaseUser.uid), {
              lessonsCompleted: p.lessonsCompleted,
              totalStudyMinutes: p.totalStudyMinutes,
              totalCorrect: p.totalCorrect,
              totalAttempted: p.totalAttempted,
              streakDays: p.streakDays,
              longestStreak: p.longestStreak,
              lastStudyDate: p.lastStudyDate,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/quizResults/${id}`);
        }
      }
    },
    [computeNextStreak, firebaseUser, queueSync]
  );

  // Notes CRUD
  const saveNote = useCallback(
    async (note: Omit<SavedNoteItem, 'id' | 'ownerId' | 'createdAtMs'>) => {
      const id = makeSafeId('note');
      const ownerId = firebaseUser?.uid || 'guest_local';
      const item: SavedNoteItem = { ...note, id, ownerId, createdAtMs: Date.now() };
      setNotes((prev) => [item, ...prev]);
      if (firebaseUser) {
        const payload = {
          ownerId: firebaseUser.uid,
          title: note.title.slice(0, 140),
          subject: note.subject.slice(0, 60),
          source: note.source,
          content: note.content.slice(0, 12000),
        };
        if (!navigator.onLine) {
          queueSync({ id, collection: 'notes', action: 'upsert', payload, createdAtMs: Date.now() });
          return;
        }
        try {
          await setDoc(doc(db, 'users', firebaseUser.uid, 'notes', id), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/notes/${id}`);
        }
      }
    },
    [firebaseUser, queueSync]
  );

  const deleteNote = useCallback(
    async (id: string) => {
      setNotes((prev) => prev.filter((n) => n.id !== id));
      if (firebaseUser && navigator.onLine) {
        try {
          await deleteDoc(doc(db, 'users', firebaseUser.uid, 'notes', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/notes/${id}`);
        }
      }
    },
    [firebaseUser]
  );

  // Reminders CRUD
  const saveReminder = useCallback(
    async (rem: Omit<ReminderItem, 'id' | 'ownerId' | 'createdAtMs'>) => {
      const id = makeSafeId('rem');
      const ownerId = firebaseUser?.uid || 'guest_local';
      const item: ReminderItem = { ...rem, id, ownerId, createdAtMs: Date.now() };
      setReminders((prev) => [item, ...prev]);
      if (firebaseUser && navigator.onLine) {
        try {
          await setDoc(doc(db, 'users', firebaseUser.uid, 'reminders', id), {
            ownerId: firebaseUser.uid,
            title: rem.title.slice(0, 120),
            subject: rem.subject.slice(0, 60),
            scheduledAt: rem.scheduledAt.slice(0, 40),
            repeatDaily: Boolean(rem.repeatDaily),
            completed: Boolean(rem.completed),
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/reminders/${id}`);
        }
      }
    },
    [firebaseUser]
  );

  const toggleReminder = useCallback(
    async (id: string, completed: boolean) => {
      setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, completed } : r)));
      if (firebaseUser && navigator.onLine) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid, 'reminders', id), { completed });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/reminders/${id}`);
        }
      }
    },
    [firebaseUser]
  );

  const deleteReminder = useCallback(
    async (id: string) => {
      setReminders((prev) => prev.filter((r) => r.id !== id));
      if (firebaseUser && navigator.onLine) {
        try {
          await deleteDoc(doc(db, 'users', firebaseUser.uid, 'reminders', id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/reminders/${id}`);
        }
      }
    },
    [firebaseUser]
  );

  // Formula bookmarks
  const toggleFormulaBookmark = useCallback(
    async (formulaId: string) => {
      const exists = bookmarkedFormulas.includes(formulaId);
      setBookmarkedFormulas((prev) => (exists ? prev.filter((x) => x !== formulaId) : [...prev, formulaId]));
      if (firebaseUser && navigator.onLine) {
        const ref = doc(db, 'users', firebaseUser.uid, 'bookmarks', formulaId);
        try {
          if (exists) {
            await deleteDoc(ref);
          } else {
            await setDoc(ref, {
              ownerId: firebaseUser.uid,
              formulaId,
              createdAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, exists ? OperationType.DELETE : OperationType.CREATE, `users/${firebaseUser.uid}/bookmarks/${formulaId}`);
        }
      }
    },
    [bookmarkedFormulas, firebaseUser]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      authReady,
      firebaseUser,
      profile,
      isServerAdmin,
      route,
      setRoute,
      theme,
      toggleTheme,
      language,
      setLanguage,
      t,
      flashcards,
      tasks,
      quizResults,
      notes,
      reminders,
      bookmarkedFormulas,
      pendingSync,
      syncing,
      signInWithGoogle,
      signInWithEmail,
      registerWithEmail,
      resetPassword,
      continueAsGuest,
      logout,
      creditSummary,
      refreshCredits,
      updateGradeLevel,
      updateDisplayName,
      saveFlashcard,
      updateFlashcard,
      deleteFlashcard,
      saveTask,
      updateTask,
      deleteTask,
      recordQuizResult,
      recordStudyActivity,
      saveNote,
      deleteNote,
      saveReminder,
      toggleReminder,
      deleteReminder,
      toggleFormulaBookmark,
      syncNow,
    }),
    [
      authReady,
      firebaseUser,
      profile,
      isServerAdmin,
      route,
      theme,
      toggleTheme,
      language,
      setLanguage,
      t,
      flashcards,
      tasks,
      quizResults,
      notes,
      reminders,
      bookmarkedFormulas,
      pendingSync,
      syncing,
      signInWithGoogle,
      signInWithEmail,
      registerWithEmail,
      resetPassword,
      continueAsGuest,
      logout,
      creditSummary,
      refreshCredits,
      updateGradeLevel,
      updateDisplayName,
      saveFlashcard,
      updateFlashcard,
      deleteFlashcard,
      saveTask,
      updateTask,
      deleteTask,
      recordQuizResult,
      recordStudyActivity,
      saveNote,
      deleteNote,
      saveReminder,
      toggleReminder,
      deleteReminder,
      toggleFormulaBookmark,
      syncNow,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
