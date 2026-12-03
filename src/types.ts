export type OptionKey = 'A' | 'B' | 'C' | 'D';

export type DifficultyLevel = 'Nhận biết' | 'Thông hiểu' | 'Vận dụng';

export interface QuestionOptions {
  A: string;
  B: string;
  C: string;
  D: string;
}

export interface Question {
  id: string;
  content: string;
  options: QuestionOptions;
  correctAnswer: OptionKey | '';
  explanation: string;
  keyTakeaway: string;
  topic: string;
  difficulty: DifficultyLevel;
  codeSnippet?: string;
  imageUrl?: string;
  isSample?: boolean;
  needsReview?: boolean;
  reviewIssues?: string[];
  wrongCount?: number;
  attemptCount?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface PublicQuestion {
  id: string;
  content: string;
  options: QuestionOptions;
  topic: string;
  difficulty: DifficultyLevel;
  codeSnippet?: string;
  imageUrl?: string;
  isSample?: boolean;
}

export interface ExamConfig {
  examDurationMinutes: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
}

export interface ActiveExamSession {
  sessionId: string;
  examToken?: string;
  studentName: string;
  studentClass: string;
  startedAt: string;
  expiresAt: string;
  durationMinutes: number;
  questions: PublicQuestion[];
}

export interface GradedQuestionDetail {
  questionId: string;
  order: number;
  content: string;
  options: QuestionOptions;
  selectedOption: OptionKey | null;
  correctOption: OptionKey;
  isCorrect: boolean;
  explanation: string;
  keyTakeaway: string;
  topic: string;
  difficulty: DifficultyLevel;
  codeSnippet?: string;
  imageUrl?: string;
}

export interface ExamResult {
  id: string;
  sessionId: string;
  studentName: string;
  studentClass: string;
  score: number;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  accuracyPercent: number;
  timeSpentSeconds: number;
  durationMinutes: number;
  submittedAt: string;
  encouragement: string;
  details: GradedQuestionDetail[];
}

export interface PracticeCheckResponse {
  questionId: string;
  selectedOption: OptionKey;
  isCorrect: boolean;
  correctAnswer: OptionKey;
  explanation: string;
  keyTakeaway: string;
}

export interface PracticeAttemptRecord {
  id: string;
  questionId: string;
  topic: string;
  isCorrect: boolean;
  timestamp: string;
}

export interface ParsedImportResponse {
  totalParsed: number;
  validCount: number;
  issueCount: number;
  duplicateCount: number;
  questions: Question[];
  warnings: string[];
}
