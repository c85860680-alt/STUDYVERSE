export type SourceType = 'pdf' | 'text' | 'url' | 'image' | 'audio' | 'note';

export interface NotebookSource {
  id: string;
  title: string;
  type: SourceType;
  url?: string;
  content: string;
  summary: string;
  keyTopics: string[];
  selected: boolean;
  createdAtMs: number;
}

export interface ChatCitation {
  number: number;
  sourceId: string;
  sourceTitle: string;
  excerpt: string;
}

export interface NotebookChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: ChatCitation[];
  followUpQuestions?: string[];
  createdAtMs: number;
}

export interface NotebookGuideData {
  title: string;
  summary: string;
  suggestedQuestions: string[];
}

export interface MindMapNode {
  title: string;
  summary: string;
  children?: MindMapNode[];
}

export interface StudioFlashcard {
  front: string;
  back: string;
}

export interface StudioQuizQuestion {
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

export interface StudioDataTable {
  title: string;
  columns: string[];
  rows: string[][];
}

export type StudioArtifactKind =
  | 'note'
  | 'study_guide'
  | 'briefing_doc'
  | 'faq'
  | 'timeline'
  | 'data_table'
  | 'mind_map'
  | 'flashcards'
  | 'quiz';

export interface NotebookArtifact {
  id: string;
  kind: StudioArtifactKind;
  title: string;
  content: string;
  mindMap?: MindMapNode;
  flashcards?: StudioFlashcard[];
  quiz?: StudioQuizQuestion[];
  tableData?: StudioDataTable;
  createdAtMs: number;
}

export interface AudioDialogueLine {
  speaker: 'Alex' | 'Sam';
  text: string;
}

export interface AudioOverviewData {
  title: string;
  script: AudioDialogueLine[];
  /** Stored only in memory/session object (not persisted to Firestore size limits) */
  audioBase64?: string;
  mimeType?: string;
  audioError?: string;
  focusPrompt?: string;
  length?: 'short' | 'default';
  generatedAtMs: number;
}

export type ChatStyle = 'default' | 'learning' | 'concise' | 'detailed';

export interface Notebook {
  id: string;
  title: string;
  emoji: string;
  sources: NotebookSource[];
  messages: NotebookChatMessage[];
  guide?: NotebookGuideData;
  artifacts: NotebookArtifact[];
  audioOverview?: AudioOverviewData;
  chatStyle: ChatStyle;
  customInstruction: string;
  createdAtMs: number;
  updatedAtMs: number;
}
