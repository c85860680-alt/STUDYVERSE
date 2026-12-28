export type LanguageCode =
  | 'auto'
  | 'en'
  | 'hi'
  | 'hinglish'
  | 'kn'
  | 'kanglish'
  | 'ur'
  | 'mr'
  | 'te'
  | 'ta'
  | 'bn'
  | 'gu'
  | 'ml'
  | 'pa';
export type ThemeMode = 'light' | 'dark';
export type UserRole = 'student' | 'teacher' | 'parent';

export type FeatureId =
  | 'ai-tutor'
  | 'notes-to-quiz'
  | 'pdf-upload'
  | 'flashcards'
  | 'mock-exams'
  | 'progress-dashboard'
  | 'voice-tutor'
  | 'study-planner'
  | 'offline-mode'
  | 'multilingual'
  | 'answer-checker'
  | 'group-study'
  | 'handwriting'
  | 'teacher-dashboard'
  | 'parent-reports'
  | 'coding-practice'
  | 'english-speaking'
  | 'formula-sheets'
  | 'revision-reminders'
  | 'accuracy-check'
  | 'study-streak'
  | 'answer-timer'
  | 'smart-summarizer'
  | 'mind-map'
  | 'doubt-solver'
  | 'homework-helper'
  | 'text-to-speech'
  | 'notes-generator'
  | 'gamification'
  | 'photo-studio'
  | 'video-studio';

export type AppRoute =
  | 'landing'
  | 'auth'
  | 'dashboard'
  | 'admin'
  | FeatureId;

export type FeatureCategory = 'All' | 'AI Tools' | 'Exams & Practice' | 'Organization' | 'Analytics' | 'Collaboration' | 'Portals';

export interface FeatureMeta {
  id: FeatureId;
  title: string;
  description: string;
  category: Exclude<FeatureCategory, 'All'>;
  color: string;
  accentBg: string;
  iconName: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  gradeLevel: number;
  preferredLanguage: LanguageCode;
  theme: ThemeMode;
  lessonsCompleted: number;
  totalStudyMinutes: number;
  totalCorrect: number;
  totalAttempted: number;
  streakDays: number;
  longestStreak: number;
  lastStudyDate: string;
  isGuest?: boolean;
}

export interface FlashcardItem {
  id: string;
  ownerId: string;
  deck: string;
  subject: string;
  front: string;
  back: string;
  mastered: boolean;
  reviewCount: number;
  createdAtMs: number;
}

export interface StudyTaskItem {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  dueDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  durationMinutes: number;
  priority: 'low' | 'medium' | 'high';
  completed: boolean;
  createdAtMs: number;
}

export interface QuizResultItem {
  id: string;
  ownerId: string;
  source: 'notes-quiz' | 'mock-exam' | 'answer-timer' | 'handwriting' | 'coding' | 'pdf';
  title: string;
  subject: string;
  correctCount: number;
  totalQuestions: number;
  accuracyPercent: number;
  durationSeconds: number;
  createdAtMs: number;
}

export interface SavedNoteItem {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  source: 'manual' | 'pdf' | 'ocr' | 'tutor' | 'translated';
  content: string;
  createdAtMs: number;
}

export interface ReminderItem {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  scheduledAt: string; // ISO local datetime string
  repeatDaily: boolean;
  completed: boolean;
  createdAtMs: number;
}

export interface StudyGroupItem {
  id: string;
  creatorId: string;
  name: string;
  subject: string;
  gradeLevel: number;
  description: string;
  visibility: 'public' | 'private';
  createdAtMs: number;
}

export interface GroupMessageItem {
  id: string;
  authorId: string;
  authorName: string;
  kind: 'message' | 'note';
  content: string;
  createdAtMs: number;
}

export interface ClassroomItem {
  id: string;
  teacherId: string;
  name: string;
  subject: string;
  gradeLevel: number;
  joinCode: string;
  createdAtMs: number;
}

export interface AssignmentItem {
  id: string;
  teacherId: string;
  title: string;
  description: string;
  dueDate: string;
  moduleId: FeatureId;
  createdAtMs: number;
}

export interface PendingSyncItem {
  id: string;
  collection: string;
  action: 'upsert' | 'delete';
  payload: Record<string, unknown>;
  createdAtMs: number;
}

export interface FormulaItem {
  id: string;
  subject: 'Mathematics' | 'Physics' | 'Chemistry';
  topic: string;
  title: string;
  expression: string;
  variables: string;
  gradeRange: string;
}

export interface CodingExercise {
  id: string;
  language: 'html' | 'css' | 'javascript' | 'python';
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  title: string;
  description: string;
  starterCode: string;
  hint: string;
  functionName?: string;
  tests: { input: string; args?: unknown[]; expected: string }[];
}
