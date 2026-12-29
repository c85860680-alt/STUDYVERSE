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
  | 'group-chat'
  | 'ai-chatbot';

export type AppRoute =
  | 'landing'
  | 'auth'
  | 'home'
  | 'dashboard'
  | 'settings'
  | 'admin'
  | FeatureId;

export type FeatureCategory =
  | 'All'
  | 'AI Tools'
  | 'Exams & Practice'
  | 'Organization'
  | 'Analytics'
  | 'Collaboration'
  | 'Portals';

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

// ============================================================================
// FEATURE 25: GROUP CHAT, PRIVATE MESSAGES & MEDIA SHARING
// ============================================================================

export interface ChatUserProfile {
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  photoURL?: string;
  bio?: string;
  updatedAtMs: number;
}

export interface ChatGroupItem {
  id: string;
  creatorId: string;
  name: string;
  avatarUrl?: string;
  description?: string;
  memberIds: string[];
  maxMembers: number;
  createdAtMs: number;
  updatedAtMs: number;
  lastMessageText?: string;
  lastMessageAtMs?: number;
}

export interface ChatAttachment {
  fileId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'pdf' | 'document' | 'audio' | 'video';
  url: string;
}

export interface ChatMessageItem {
  id: string;
  senderId: string;
  senderName: string;
  senderUsername?: string;
  text: string;
  attachments?: ChatAttachment[];
  replyToId?: string;
  replyToPreview?: string;
  readBy?: string[];
  createdAtMs: number;
}

export interface ChatInviteItem {
  id: string;
  kind: 'group' | 'direct';
  fromUid: string;
  fromUsername: string;
  fromDisplayName: string;
  toUid: string;
  groupId?: string;
  groupName?: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DirectChatThread {
  id: string;
  participantIds: string[];
  participantNames: Record<string, string>;
  participantUsernames: Record<string, string>;
  createdAtMs: number;
  updatedAtMs: number;
  lastMessageText?: string;
  lastMessageAtMs?: number;
}

export interface UserBlockItem {
  id: string;
  blockerId: string;
  blockedId: string;
  blockedUsername: string;
  createdAtMs: number;
}

export interface ChatReportItem {
  id: string;
  reporterId: string;
  targetUid: string;
  targetGroupId?: string;
  reason: string;
  createdAtMs: number;
}

// ============================================================================
// FEATURE 26: STANDALONE AI CHATBOT
// ============================================================================

export type ChatbotMode =
  | 'general'
  | 'study'
  | 'creative'
  | 'coding'
  | 'writing';

export interface ChatbotAttachment {
  name: string;
  mimeType: string;
  kind: 'image' | 'document';
  sizeBytes: number;
}

export interface ChatbotMessageItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachment?: ChatbotAttachment;
  createdAtMs: number;
}

export interface ChatbotSessionItem {
  id: string;
  ownerId: string;
  title: string;
  mode: ChatbotMode;
  messages: ChatbotMessageItem[];
  createdAtMs: number;
  updatedAtMs: number;
}
