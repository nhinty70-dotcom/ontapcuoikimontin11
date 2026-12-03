import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  ExamConfig,
  ExamResult,
  OptionKey,
  Question,
  QuestionOptions,
} from '../src/types.ts';
import { SAMPLE_QUESTIONS } from './seedData.ts';

export interface StoredOptionMapping {
  A: OptionKey;
  B: OptionKey;
  C: OptionKey;
  D: OptionKey;
}

export interface StoredExamSessionItem {
  order: number;
  questionId: string;
  displayedOptions: QuestionOptions;
  /** Maps displayed letter (A/B/C/D) back to original option letter in DB */
  optionMap: StoredOptionMapping;
}

export interface StoredExamSession {
  sessionId: string;
  studentName: string;
  studentClass: string;
  startedAt: string;
  expiresAt: string;
  durationMinutes: number;
  submitted: boolean;
  items: StoredExamSessionItem[];
}

export interface TeacherCredential {
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
}

interface LocalDatabaseSchema {
  questions: Question[];
  examSessions: StoredExamSession[];
  examResults: ExamResult[];
  examConfig: ExamConfig;
  teacherCredential: TeacherCredential | null;
}

const DEFAULT_CONFIG: ExamConfig = {
  examDurationMinutes: 15,
  shuffleQuestions: true,
  shuffleOptions: true,
};

const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'tin11_data')
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

let memoryDbCache: LocalDatabaseSchema | null = null;
let supabaseClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!supabaseClient) {
    supabaseClient = createClient(
      process.env.SUPABASE_URL!.trim(),
      process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
      { auth: { persistSession: false } }
    );
  }
  return supabaseClient;
}

function createInitialLocalDb(): LocalDatabaseSchema {
  return {
    questions: structuredClone(SAMPLE_QUESTIONS),
    examSessions: [],
    examResults: [],
    examConfig: { ...DEFAULT_CONFIG },
    teacherCredential: null,
  };
}

function ensureLocalDb(): LocalDatabaseSchema {
  if (memoryDbCache) return memoryDbCache;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      const initial = createInitialLocalDb();
      fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
      memoryDbCache = initial;
      return initial;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalDatabaseSchema>;
    const hydrated: LocalDatabaseSchema = {
      questions: Array.isArray(parsed.questions) && parsed.questions.length > 0
        ? parsed.questions
        : structuredClone(SAMPLE_QUESTIONS),
      examSessions: Array.isArray(parsed.examSessions) ? parsed.examSessions : [],
      examResults: Array.isArray(parsed.examResults) ? parsed.examResults : [],
      examConfig: parsed.examConfig ? { ...DEFAULT_CONFIG, ...parsed.examConfig } : { ...DEFAULT_CONFIG },
      teacherCredential: parsed.teacherCredential ?? null,
    };
    memoryDbCache = hydrated;
    return hydrated;
  } catch {
    memoryDbCache = createInitialLocalDb();
    return memoryDbCache;
  }
}

function saveLocalDb(db: LocalDatabaseSchema): void {
  memoryDbCache = db;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch {
    // Keep safely in memoryDbCache if filesystem is read-only
  }
}

function mapRowToQuestion(row: Record<string, unknown>): Question {
  return {
    id: String(row.id),
    content: String(row.content ?? ''),
    options: (row.options as QuestionOptions) ?? { A: '', B: '', C: '', D: '' },
    correctAnswer: (row.correct_answer as OptionKey | '') ?? '',
    explanation: String(row.explanation ?? ''),
    keyTakeaway: String(row.key_takeaway ?? ''),
    topic: String(row.topic ?? 'Kiến thức chung'),
    difficulty: (row.difficulty as Question['difficulty']) ?? 'Nhận biết',
    codeSnippet: row.code_snippet ? String(row.code_snippet) : undefined,
    imageUrl: row.image_url ? String(row.image_url) : undefined,
    isSample: Boolean(row.is_sample),
    needsReview: Boolean(row.needs_review),
    reviewIssues: Array.isArray(row.review_issues) ? (row.review_issues as string[]) : [],
    wrongCount: Number(row.wrong_count ?? 0),
    attemptCount: Number(row.attempt_count ?? 0),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function mapQuestionToRow(q: Question): Record<string, unknown> {
  return {
    id: q.id,
    content: q.content,
    options: q.options,
    correct_answer: q.correctAnswer,
    explanation: q.explanation,
    key_takeaway: q.keyTakeaway,
    topic: q.topic,
    difficulty: q.difficulty,
    code_snippet: q.codeSnippet ?? null,
    image_url: q.imageUrl ?? null,
    is_sample: Boolean(q.isSample),
    needs_review: Boolean(q.needsReview),
    review_issues: q.reviewIssues ?? [],
    wrong_count: q.wrongCount ?? 0,
    attempt_count: q.attemptCount ?? 0,
    created_at: q.createdAt,
    updated_at: q.updatedAt ?? null,
  };
}

export async function getQuestions(): Promise<Question[]> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb
      .from('questions')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) {
      throw new Error('Không thể tải ngân hàng câu hỏi từ Supabase.', { cause: error });
    }
    if (!data || data.length === 0) {
      await replaceAllQuestions(structuredClone(SAMPLE_QUESTIONS));
      return structuredClone(SAMPLE_QUESTIONS);
    }
    return data.map((row) => mapRowToQuestion(row as Record<string, unknown>));
  }
  return ensureLocalDb().questions;
}

export async function getQuestionById(id: string): Promise<Question | null> {
  const questions = await getQuestions();
  return questions.find((q) => q.id === id) ?? null;
}

export async function upsertQuestion(question: Question): Promise<Question> {
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from('questions').upsert(mapQuestionToRow(question), { onConflict: 'id' });
    if (error) {
      throw new Error('Không thể lưu câu hỏi lên Supabase.', { cause: error });
    }
    return question;
  }
  const db = ensureLocalDb();
  const idx = db.questions.findIndex((q) => q.id === question.id);
  if (idx >= 0) {
    db.questions[idx] = question;
  } else {
    db.questions.push(question);
  }
  saveLocalDb(db);
  return question;
}

export async function appendQuestions(newQuestions: Question[]): Promise<void> {
  if (newQuestions.length === 0) return;
  const sb = getSupabase();
  if (sb) {
    const rows = newQuestions.map(mapQuestionToRow);
    const { error } = await sb.from('questions').upsert(rows, { onConflict: 'id' });
    if (error) {
      throw new Error('Không thể thêm câu hỏi vào Supabase.', { cause: error });
    }
    return;
  }
  const db = ensureLocalDb();
  db.questions.push(...newQuestions);
  saveLocalDb(db);
}

export async function replaceAllQuestions(newQuestions: Question[]): Promise<void> {
  const sb = getSupabase();
  if (sb) {
    const { error: delError } = await sb.from('questions').delete().neq('id', '');
    if (delError) {
      throw new Error('Không thể xóa ngân hàng câu hỏi cũ trên Supabase.', { cause: delError });
    }
    if (newQuestions.length > 0) {
      const { error: insError } = await sb.from('questions').insert(newQuestions.map(mapQuestionToRow));
      if (insError) {
        throw new Error('Không thể lưu ngân hàng câu hỏi mới lên Supabase.', { cause: insError });
      }
    }
    return;
  }
  const db = ensureLocalDb();
  db.questions = newQuestions;
  saveLocalDb(db);
}

export async function deleteQuestion(id: string): Promise<boolean> {
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from('questions').delete().eq('id', id);
    if (error) {
      throw new Error('Không thể xóa câu hỏi trên Supabase.', { cause: error });
    }
    return true;
  }
  const db = ensureLocalDb();
  const before = db.questions.length;
  db.questions = db.questions.filter((q) => q.id !== id);
  saveLocalDb(db);
  return db.questions.length < before;
}

export async function deleteSampleQuestions(): Promise<number> {
  const sb = getSupabase();
  if (sb) {
    const { data } = await sb.from('questions').select('id').eq('is_sample', true);
    const count = data?.length ?? 0;
    const { error } = await sb.from('questions').delete().eq('is_sample', true);
    if (error) {
      throw new Error('Không thể xóa câu hỏi mẫu trên Supabase.', { cause: error });
    }
    return count;
  }
  const db = ensureLocalDb();
  const before = db.questions.length;
  db.questions = db.questions.filter((q) => !q.isSample);
  saveLocalDb(db);
  return before - db.questions.length;
}

export async function incrementQuestionStats(updates: Array<{ questionId: string; isCorrect: boolean }>): Promise<void> {
  if (updates.length === 0) return;
  const map = new Map<string, { attempts: number; wrongs: number }>();
  for (const item of updates) {
    const cur = map.get(item.questionId) ?? { attempts: 0, wrongs: 0 };
    cur.attempts += 1;
    if (!item.isCorrect) cur.wrongs += 1;
    map.set(item.questionId, cur);
  }

  const sb = getSupabase();
  if (sb) {
    const questions = await getQuestions();
    const touched: Record<string, unknown>[] = [];
    for (const q of questions) {
      const delta = map.get(q.id);
      if (delta) {
        q.attemptCount = (q.attemptCount ?? 0) + delta.attempts;
        q.wrongCount = (q.wrongCount ?? 0) + delta.wrongs;
        touched.push(mapQuestionToRow(q));
      }
    }
    if (touched.length > 0) {
      await sb.from('questions').upsert(touched, { onConflict: 'id' });
    }
    return;
  }

  const db = ensureLocalDb();
  for (const q of db.questions) {
    const delta = map.get(q.id);
    if (delta) {
      q.attemptCount = (q.attemptCount ?? 0) + delta.attempts;
      q.wrongCount = (q.wrongCount ?? 0) + delta.wrongs;
    }
  }
  saveLocalDb(db);
}

export async function getExamConfig(): Promise<ExamConfig> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb
      .from('app_config')
      .select('value')
      .eq('key', 'exam_config')
      .maybeSingle();
    if (error) {
      throw new Error('Không thể đọc cấu hình thi từ Supabase.', { cause: error });
    }
    if (data?.value) {
      return { ...DEFAULT_CONFIG, ...(data.value as Partial<ExamConfig>) };
    }
    return { ...DEFAULT_CONFIG };
  }
  return ensureLocalDb().examConfig;
}

export async function saveExamConfig(config: ExamConfig): Promise<ExamConfig> {
  const sanitized: ExamConfig = {
    examDurationMinutes: Math.min(120, Math.max(1, Math.round(config.examDurationMinutes || 15))),
    shuffleQuestions: Boolean(config.shuffleQuestions),
    shuffleOptions: Boolean(config.shuffleOptions),
  };
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from('app_config').upsert(
      { key: 'exam_config', value: sanitized, updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    );
    if (error) {
      throw new Error('Không thể lưu cấu hình thi lên Supabase.', { cause: error });
    }
    return sanitized;
  }
  const db = ensureLocalDb();
  db.examConfig = sanitized;
  saveLocalDb(db);
  return sanitized;
}

export async function saveExamSession(session: StoredExamSession): Promise<void> {
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from('exam_sessions').upsert(
      {
        session_id: session.sessionId,
        student_name: session.studentName,
        student_class: session.studentClass,
        started_at: session.startedAt,
        expires_at: session.expiresAt,
        duration_minutes: session.durationMinutes,
        submitted: session.submitted,
        question_items: session.items,
      },
      { onConflict: 'session_id' }
    );
    if (error) {
      throw new Error('Không thể tạo phiên làm bài trên Supabase.', { cause: error });
    }
    return;
  }
  const db = ensureLocalDb();
  const idx = db.examSessions.findIndex((s) => s.sessionId === session.sessionId);
  if (idx >= 0) {
    db.examSessions[idx] = session;
  } else {
    db.examSessions.push(session);
    if (db.examSessions.length > 500) {
      db.examSessions = db.examSessions.slice(-500);
    }
  }
  saveLocalDb(db);
}

export async function getExamSession(sessionId: string): Promise<StoredExamSession | null> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb
      .from('exam_sessions')
      .select('*')
      .eq('session_id', sessionId)
      .maybeSingle();
    if (error) {
      throw new Error('Không thể tải phiên làm bài từ Supabase.', { cause: error });
    }
    if (!data) return null;
    return {
      sessionId: String(data.session_id),
      studentName: String(data.student_name),
      studentClass: String(data.student_class),
      startedAt: String(data.started_at),
      expiresAt: String(data.expires_at),
      durationMinutes: Number(data.duration_minutes),
      submitted: Boolean(data.submitted),
      items: (data.question_items as StoredExamSessionItem[]) ?? [],
    };
  }
  const db = ensureLocalDb();
  return db.examSessions.find((s) => s.sessionId === sessionId) ?? null;
}

export async function saveExamResult(result: ExamResult): Promise<void> {
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from('exam_results').insert({
      id: result.id,
      session_id: result.sessionId,
      student_name: result.studentName,
      student_class: result.studentClass,
      score: result.score,
      total_questions: result.totalQuestions,
      correct_count: result.correctCount,
      wrong_count: result.wrongCount,
      unanswered_count: result.unansweredCount,
      accuracy_percent: result.accuracyPercent,
      time_spent_seconds: result.timeSpentSeconds,
      duration_minutes: result.durationMinutes,
      submitted_at: result.submittedAt,
      encouragement: result.encouragement,
      details: result.details,
    });
    if (error) {
      throw new Error('Không thể lưu kết quả bài thi lên Supabase.', { cause: error });
    }
    return;
  }
  const db = ensureLocalDb();
  db.examResults.unshift(result);
  saveLocalDb(db);
}

export async function getExamResults(): Promise<ExamResult[]> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb
      .from('exam_results')
      .select('*')
      .order('submitted_at', { ascending: false })
      .limit(500);
    if (error) {
      throw new Error('Không thể tải lịch sử bài thi từ Supabase.', { cause: error });
    }
    return (data ?? []).map((row) => ({
      id: String(row.id),
      sessionId: String(row.session_id),
      studentName: String(row.student_name),
      studentClass: String(row.student_class),
      score: Number(row.score),
      totalQuestions: Number(row.total_questions),
      correctCount: Number(row.correct_count),
      wrongCount: Number(row.wrong_count),
      unansweredCount: Number(row.unanswered_count),
      accuracyPercent: Number(row.accuracy_percent),
      timeSpentSeconds: Number(row.time_spent_seconds),
      durationMinutes: Number(row.duration_minutes),
      submittedAt: String(row.submitted_at),
      encouragement: String(row.encouragement),
      details: (row.details as ExamResult['details']) ?? [],
    }));
  }
  return ensureLocalDb().examResults;
}

export async function getExamResultBySessionId(sessionId: string): Promise<ExamResult | null> {
  const results = await getExamResults();
  return results.find((r) => r.sessionId === sessionId) ?? null;
}

export async function getTeacherCredential(): Promise<TeacherCredential | null> {
  const sb = getSupabase();
  if (sb) {
    const { data, error } = await sb
      .from('app_config')
      .select('value')
      .eq('key', 'teacher_credential')
      .maybeSingle();
    if (error) {
      throw new Error('Không thể đọc thông tin giáo viên từ Supabase.', { cause: error });
    }
    return (data?.value as TeacherCredential | undefined) ?? null;
  }
  return ensureLocalDb().teacherCredential;
}

export async function saveTeacherCredential(cred: TeacherCredential): Promise<void> {
  const sb = getSupabase();
  if (sb) {
    const { error } = await sb.from('app_config').upsert(
      { key: 'teacher_credential', value: cred, updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    );
    if (error) {
      throw new Error('Không thể lưu thông tin giáo viên lên Supabase.', { cause: error });
    }
    return;
  }
  const db = ensureLocalDb();
  db.teacherCredential = cred;
  saveLocalDb(db);
}
