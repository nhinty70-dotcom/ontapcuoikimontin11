import type { ExamResult, OptionKey, PracticeAttemptRecord } from '../types.ts';

const THEME_KEY = 'tin11_theme';
const ACTIVE_EXAM_KEY = 'tin11_active_exam_v1';
const PRACTICE_WRONG_KEY = 'tin11_practice_wrong_ids_v1';
const PRACTICE_HISTORY_KEY = 'tin11_practice_history_v1';
const EXAM_HISTORY_KEY = 'tin11_exam_history_v1';
const STUDENT_PROFILE_KEY = 'tin11_student_profile_v1';

export interface StoredActiveExamProgress {
  sessionId: string;
  examToken?: string;
  answers: Record<string, OptionKey | null>;
  flaggedIds: string[];
  currentIndex: number;
}

export function getStoredTheme(): 'light' | 'dark' {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'dark' || val === 'light') return val;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export function setStoredTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function getActiveExamProgress(): StoredActiveExamProgress | null {
  try {
    const raw = localStorage.getItem(ACTIVE_EXAM_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredActiveExamProgress;
  } catch {
    return null;
  }
}

export function saveActiveExamProgress(progress: StoredActiveExamProgress): void {
  try {
    localStorage.setItem(ACTIVE_EXAM_KEY, JSON.stringify(progress));
  } catch {
    // ignore
  }
}

export function clearActiveExamProgress(): void {
  try {
    localStorage.removeItem(ACTIVE_EXAM_KEY);
  } catch {
    // ignore
  }
}

export function getPracticeWrongIds(): string[] {
  try {
    const raw = localStorage.getItem(PRACTICE_WRONG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function updatePracticeWrongIds(questionId: string, isCorrect: boolean): string[] {
  const current = new Set(getPracticeWrongIds());
  if (isCorrect) {
    current.delete(questionId);
  } else {
    current.add(questionId);
  }
  const arr = Array.from(current);
  try {
    localStorage.setItem(PRACTICE_WRONG_KEY, JSON.stringify(arr));
  } catch {
    // ignore
  }
  return arr;
}

export function addPracticeWrongIds(ids: string[]): void {
  const current = new Set(getPracticeWrongIds());
  for (const id of ids) current.add(id);
  try {
    localStorage.setItem(PRACTICE_WRONG_KEY, JSON.stringify(Array.from(current)));
  } catch {
    // ignore
  }
}

export function getPracticeHistory(): PracticeAttemptRecord[] {
  try {
    const raw = localStorage.getItem(PRACTICE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendPracticeHistory(record: PracticeAttemptRecord): void {
  const current = getPracticeHistory();
  const next = [record, ...current].slice(0, 300);
  try {
    localStorage.setItem(PRACTICE_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function getStoredExamHistory(): ExamResult[] {
  try {
    const raw = localStorage.getItem(EXAM_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExamResult[]) : [];
  } catch {
    return [];
  }
}

export function appendStoredExamHistory(result: ExamResult): void {
  const current = getStoredExamHistory().filter((r) => r.id !== result.id);
  const next = [result, ...current].slice(0, 100);
  try {
    localStorage.setItem(EXAM_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function getStoredStudentProfile(): { studentName: string; studentClass: string } {
  try {
    const raw = localStorage.getItem(STUDENT_PROFILE_KEY);
    if (!raw) return { studentName: '', studentClass: '' };
    const parsed = JSON.parse(raw) as { studentName?: string; studentClass?: string };
    return {
      studentName: parsed.studentName ?? '',
      studentClass: parsed.studentClass ?? '',
    };
  } catch {
    return { studentName: '', studentClass: '' };
  }
}

export function saveStoredStudentProfile(studentName: string, studentClass: string): void {
  try {
    localStorage.setItem(STUDENT_PROFILE_KEY, JSON.stringify({ studentName, studentClass }));
  } catch {
    // ignore
  }
}
