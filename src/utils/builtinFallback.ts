import { BUILTIN_QUESTIONS } from '../data/builtinQuestions.ts';
import type { OverviewData } from '../components/HomeView.tsx';
import type {
  ActiveExamSession,
  ExamResult,
  GradedQuestionDetail,
  OptionKey,
  PracticeCheckResponse,
  PublicQuestion,
  Question,
  QuestionOptions,
} from '../types.ts';
import { getStoredExamHistory } from './storage.ts';

const LOCAL_EXAM_SESSION_KEY = 'tin11_local_fallback_exam_v1';

interface LocalExamSessionItem {
  order: number;
  questionId: string;
  displayedOptions: QuestionOptions;
  optionMap: Record<OptionKey, OptionKey>;
}

interface StoredLocalExamSession {
  sessionId: string;
  studentName: string;
  studentClass: string;
  startedAt: string;
  expiresAt: string;
  durationMinutes: number;
  items: LocalExamSessionItem[];
}

function shuffleLocal<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function toPublicQuestion(q: Question, overrideOptions?: QuestionOptions): PublicQuestion {
  return {
    id: q.id,
    content: q.content,
    options: overrideOptions ?? q.options,
    topic: q.topic,
    difficulty: q.difficulty,
    codeSnippet: q.codeSnippet,
    imageUrl: q.imageUrl,
    isSample: q.isSample,
  };
}

export function getBuiltinOverview(): OverviewData {
  const topicMap = new Map<string, number>();
  for (const q of BUILTIN_QUESTIONS) {
    topicMap.set(q.topic, (topicMap.get(q.topic) ?? 0) + 1);
  }
  return {
    totalQuestions: BUILTIN_QUESTIONS.length,
    validQuestions: BUILTIN_QUESTIONS.length,
    sampleQuestions: BUILTIN_QUESTIONS.length,
    needsReviewCount: 0,
    totalExamAttempts: getStoredExamHistory().length,
    topics: Array.from(topicMap.entries()).map(([name, count]) => ({ name, count })),
    examConfig: {
      examDurationMinutes: 15,
      shuffleQuestions: true,
      shuffleOptions: true,
    },
    storageMode: 'local',
  };
}

export function getBuiltinPracticeQuestions(
  mode: 'all' | 'topic' | 'random' | 'wrong',
  topic?: string,
  wrongIds?: string[]
): PublicQuestion[] {
  let list = [...BUILTIN_QUESTIONS];
  if (mode === 'wrong') {
    const idSet = new Set(wrongIds ?? []);
    list = list.filter((q) => idSet.has(q.id));
  } else if (mode === 'topic' && topic && topic !== 'Tất cả') {
    list = list.filter((q) => q.topic === topic);
  }
  if (mode === 'random') {
    list = shuffleLocal(list);
  }
  return list.map((q) => toPublicQuestion(q));
}

export function checkBuiltinPracticeAnswer(
  questionId: string,
  selectedOption: OptionKey
): PracticeCheckResponse | null {
  const q = BUILTIN_QUESTIONS.find((item) => item.id === questionId);
  if (!q || !q.correctAnswer) return null;
  const correctAnswer = q.correctAnswer as OptionKey;
  return {
    questionId: q.id,
    selectedOption,
    isCorrect: correctAnswer === selectedOption,
    correctAnswer,
    explanation: q.explanation || 'Đáp án đúng theo ngân hàng câu hỏi.',
    keyTakeaway: q.keyTakeaway || '',
  };
}

export function startBuiltinExamSession(
  studentName: string,
  studentClass: string,
  durationMinutes = 15
): ActiveExamSession {
  const chosen = shuffleLocal(BUILTIN_QUESTIONS).slice(0, 14);
  const sessionId = `local-exam-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const startedAtMs = Date.now();
  const expiresAtMs = startedAtMs + durationMinutes * 60 * 1000;

  const items: LocalExamSessionItem[] = chosen.map((q, idx) => {
    const letters = shuffleLocal<OptionKey>(['A', 'B', 'C', 'D']);
    const optionMap: Record<OptionKey, OptionKey> = {
      A: letters[0],
      B: letters[1],
      C: letters[2],
      D: letters[3],
    };
    const displayedOptions: QuestionOptions = {
      A: q.options[optionMap.A],
      B: q.options[optionMap.B],
      C: q.options[optionMap.C],
      D: q.options[optionMap.D],
    };
    return {
      order: idx + 1,
      questionId: q.id,
      displayedOptions,
      optionMap,
    };
  });

  const stored: StoredLocalExamSession = {
    sessionId,
    studentName,
    studentClass,
    startedAt: new Date(startedAtMs).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
    durationMinutes,
    items,
  };

  try {
    localStorage.setItem(LOCAL_EXAM_SESSION_KEY, JSON.stringify(stored));
  } catch {
    // ignore
  }

  const questionById = new Map(chosen.map((q) => [q.id, q]));
  return {
    sessionId,
    studentName,
    studentClass,
    startedAt: stored.startedAt,
    expiresAt: stored.expiresAt,
    durationMinutes,
    questions: items.map((item) => toPublicQuestion(questionById.get(item.questionId)!, item.displayedOptions)),
  };
}

export function restoreBuiltinExamSession(sessionId: string): ActiveExamSession | null {
  try {
    const raw = localStorage.getItem(LOCAL_EXAM_SESSION_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredLocalExamSession;
    if (stored.sessionId !== sessionId) return null;
    const qMap = new Map(BUILTIN_QUESTIONS.map((q) => [q.id, q]));
    const questions = stored.items
      .map((item) => {
        const orig = qMap.get(item.questionId);
        return orig ? toPublicQuestion(orig, item.displayedOptions) : null;
      })
      .filter((q): q is PublicQuestion => Boolean(q));

    return {
      sessionId: stored.sessionId,
      studentName: stored.studentName,
      studentClass: stored.studentClass,
      startedAt: stored.startedAt,
      expiresAt: stored.expiresAt,
      durationMinutes: stored.durationMinutes,
      questions,
    };
  } catch {
    return null;
  }
}

export function submitBuiltinExamSession(
  sessionId: string,
  answers: Record<string, OptionKey | null>,
  fallbackQuestions?: PublicQuestion[],
  fallbackMeta?: { studentName: string; studentClass: string; startedAt: string; durationMinutes: number }
): ExamResult {
  let stored: StoredLocalExamSession | null = null;
  try {
    const raw = localStorage.getItem(LOCAL_EXAM_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredLocalExamSession;
      if (parsed.sessionId === sessionId) stored = parsed;
    }
    localStorage.removeItem(LOCAL_EXAM_SESSION_KEY);
  } catch {
    // ignore
  }

  const qMap = new Map(BUILTIN_QUESTIONS.map((q) => [q.id, q]));

  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  const items: LocalExamSessionItem[] = stored
    ? stored.items
    : (fallbackQuestions ?? []).map((q, idx) => ({
        order: idx + 1,
        questionId: q.id,
        displayedOptions: q.options,
        optionMap: { A: 'A', B: 'B', C: 'C', D: 'D' },
      }));

  const details: GradedQuestionDetail[] = items.map((item) => {
    const orig = qMap.get(item.questionId);
    const selectedOption = answers[item.questionId] ?? null;
    const origCorrect = (orig?.correctAnswer || 'A') as OptionKey;
    const displayedCorrectLetter =
      (['A', 'B', 'C', 'D'] as OptionKey[]).find((l) => {
        if (stored) return item.optionMap[l] === origCorrect;
        return orig && item.displayedOptions[l] === orig.options[origCorrect];
      }) ?? 'A';

    let isCorrect = false;
    if (!selectedOption) {
      unansweredCount += 1;
    } else {
      isCorrect = selectedOption === displayedCorrectLetter;
      if (isCorrect) correctCount += 1;
      else wrongCount += 1;
    }

    return {
      questionId: item.questionId,
      order: item.order,
      content: orig?.content ?? 'Câu hỏi Tin học 11',
      options: item.displayedOptions,
      selectedOption,
      correctOption: displayedCorrectLetter,
      isCorrect,
      explanation: orig?.explanation || 'Đáp án đúng theo ngân hàng câu hỏi.',
      keyTakeaway: orig?.keyTakeaway || 'Ôn tập lại khái niệm cốt lõi của câu hỏi này.',
      topic: orig?.topic ?? 'Kiến thức chung',
      difficulty: orig?.difficulty ?? 'Nhận biết',
      codeSnippet: orig?.codeSnippet,
      imageUrl: orig?.imageUrl,
    };
  });

  const totalQuestions = details.length || 14;
  const score = Math.round((correctCount / totalQuestions) * 10 * 100) / 100;
  const accuracyPercent = Math.round((correctCount / totalQuestions) * 100 * 10) / 10;
  const nowMs = Date.now();
  const durationMinutes = stored?.durationMinutes ?? fallbackMeta?.durationMinutes ?? 15;
  const startedMs = new Date(stored?.startedAt ?? fallbackMeta?.startedAt ?? nowMs).getTime();
  const timeSpentSeconds = Math.min(durationMinutes * 60, Math.max(1, Math.round((nowMs - startedMs) / 1000)));

  let encouragement = 'Hãy ôn tập thêm và thử lại nhé!';
  if (score >= 9) encouragement = 'Xuất sắc!';
  else if (score >= 8) encouragement = 'Rất tốt!';
  else if (score >= 6.5) encouragement = 'Khá tốt!';
  else if (score >= 5) encouragement = 'Cần cố gắng thêm!';

  return {
    id: `res-local-${Date.now().toString(36)}`,
    sessionId,
    studentName: stored?.studentName ?? fallbackMeta?.studentName ?? 'Học sinh',
    studentClass: stored?.studentClass ?? fallbackMeta?.studentClass ?? '11',
    score,
    totalQuestions,
    correctCount,
    wrongCount,
    unansweredCount,
    accuracyPercent,
    timeSpentSeconds,
    durationMinutes,
    submittedAt: new Date(nowMs).toISOString(),
    encouragement,
    details,
  };
}
