export type ThemeMode = 'light' | 'beige' | 'dark';
export type ChunkSize = 10 | 15;
export type AppTab = 'explore' | 'pyq' | 'saved';
export type ActiveRoute = 'explore' | 'pyq' | 'saved' | 'practice' | 'profile';
export type DataSourceMode = 'firestore' | 'local';

export interface Question {
  id: string;
  question: string;
  options: string[];
  answer: string;
  answerIndex: number;
  answerLetter: string;
  explanation: string;
  subjectSlug: string;
  subjectName: string;
  topicSlug: string;
  topicName: string;
  section: string;
  isPyq: boolean;
  examYear: number | null;
  paper: string | null;
  questionFormat: string;
  hasExplanation: boolean;
  hasImage: boolean;
  imageUrl: string | null;
  metaTags: string[];
  questionIndex: number;
  wordCount: number;
  randBucket: number;
}

export interface TopicSummary {
  topicSlug: string;
  topicName: string;
  questionCount: number;
  pyqCount: number;
}

export interface SubjectTaxonomy {
  subjectSlug: string;
  subjectName: string;
  sections: string[];
  totalQuestions: number;
  pyqCount: number;
  topicCount: number;
  topics: TopicSummary[];
}

export interface AppStats {
  totalQuestions: number;
  sections: string[];
  papers: string[];
  examYears: number[];
}

export interface ChunkCursor {
  lastQuestionIndex: number | null;
  lastExamYear: number | null;
  lastId: string | null;
}

export interface ChunkPage {
  questions: Question[];
  cursor: ChunkCursor;
  hasMore: boolean;
  totalCount?: number;
  source: DataSourceMode;
}

export interface PracticeLaunchConfig {
  mode: 'topic' | 'pyq' | 'mistakes';
  title: string;
  subtitle?: string;
  subjectSlug?: string;
  topicSlug?: string;
  section?: string;
  examYear?: number | null;
  paper?: string;
  chunkSize: ChunkSize;
  initialQuestions?: Question[];
}

export interface SavedQuestionRecord {
  ownerId?: string;
  questionId: string;
  type: 'bookmark' | 'mistake';
  subjectName: string;
  topicName: string;
  questionPreview: string;
  questionData: Question;
  savedAtMillis: number;
}

export interface ChunkAttempt {
  ownerId?: string;
  id: string;
  subjectSlug: string;
  topicSlug: string;
  topicName: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  score: number;
  maxScore: number;
  timestampMillis: number;
}

export interface UserPreferences {
  theme: ThemeMode;
  chunkSize: ChunkSize;
  negativeMarking: boolean;
}

export interface SyncProgress {
  uploadedCount: number;
  totalAvailable: number;
  taxonomySynced: boolean;
}

export const FEATURE_FLAGS = {
  GEN_AI_ENABLED: false,
} as const;
