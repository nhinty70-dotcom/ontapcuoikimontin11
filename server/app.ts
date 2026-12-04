import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import type {
  ActiveExamSession,
  ExamResult,
  GradedQuestionDetail,
  OptionKey,
  PublicQuestion,
  Question,
  QuestionOptions,
} from '../src/types.ts';
import {
  getTeacherAuthStatus,
  loginTeacher,
  requireTeacherAuth,
  sealExamSession,
  setupInitialTeacher,
  unsealExamSession,
  type AuthenticatedTeacherRequest,
} from './auth.ts';
import {
  appendQuestions,
  deleteQuestion,
  deleteSampleQuestions,
  getExamConfig,
  getExamResultBySessionId,
  getExamResults,
  getExamSession,
  getQuestionById,
  getQuestions,
  incrementQuestionStats,
  isSupabaseConfigured,
  replaceAllQuestions,
  saveExamConfig,
  saveExamResult,
  saveExamSession,
  upsertQuestion,
  type StoredExamSession,
  type StoredExamSessionItem,
  type StoredOptionMapping,
} from './storage.ts';

dotenv.config();

const app = express();
const EXAM_QUESTION_COUNT = 14;

app.use(express.json({ limit: '10mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function isValidQuestion(q: Question): boolean {
  return (
    Boolean(q.content.trim()) &&
    Boolean(q.options.A.trim()) &&
    Boolean(q.options.B.trim()) &&
    Boolean(q.options.C.trim()) &&
    Boolean(q.options.D.trim()) &&
    ['A', 'B', 'C', 'D'].includes(q.correctAnswer)
  );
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

function computeEncouragement(score: number): string {
  if (score >= 9) return 'Xuất sắc!';
  if (score >= 8) return 'Rất tốt!';
  if (score >= 6.5) return 'Khá tốt!';
  if (score >= 5) return 'Cần cố gắng thêm!';
  return 'Hãy ôn tập thêm và thử lại nhé!';
}

function validateQuestionLite(
  q: Question,
  existingNormalized: Set<string>,
  batchNormalized: Set<string>
): Question {
  const issues: string[] = [];
  if (!q.content.trim()) issues.push('Thiếu nội dung câu hỏi');
  if (!q.options.A.trim() || !q.options.B.trim() || !q.options.C.trim() || !q.options.D.trim()) {
    issues.push('Thiếu phương án trả lời (cần đủ A, B, C, D)');
  }
  if (!['A', 'B', 'C', 'D'].includes(q.correctAnswer)) {
    issues.push('Thiếu hoặc không xác định được đáp án đúng');
  }
  const norm = q.content
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,;:!?'"`]/g, '')
    .trim();
  if (norm && (existingNormalized.has(norm) || batchNormalized.has(norm))) {
    issues.push('Câu hỏi bị trùng lặp nội dung');
  }
  if (norm) batchNormalized.add(norm);
  return {
    ...q,
    needsReview: issues.length > 0,
    reviewIssues: issues,
  };
}

// ---------- Public Overview & Student Routes ----------

app.get('/api/overview', async (_req: Request, res: Response) => {
  try {
    const [questions, config, results] = await Promise.all([
      getQuestions(),
      getExamConfig(),
      getExamResults(),
    ]);
    const valid = questions.filter(isValidQuestion);
    const topicMap = new Map<string, number>();
    for (const q of valid) {
      topicMap.set(q.topic, (topicMap.get(q.topic) ?? 0) + 1);
    }
    res.json({
      totalQuestions: questions.length,
      validQuestions: valid.length,
      sampleQuestions: questions.filter((q) => q.isSample).length,
      needsReviewCount: questions.filter((q) => q.needsReview).length,
      totalExamAttempts: results.length,
      topics: Array.from(topicMap.entries()).map(([name, count]) => ({ name, count })),
      examConfig: config,
      storageMode: isSupabaseConfigured() ? 'supabase' : 'local',
    });
  } catch (err) {
    console.error('Overview error:', err);
    res.status(500).json({ error: 'Không thể tải thông tin tổng quan hệ thống.' });
  }
});

app.get('/api/practice/questions', async (req: Request, res: Response) => {
  try {
    const topic = typeof req.query.topic === 'string' ? req.query.topic.trim() : '';
    const mode = typeof req.query.mode === 'string' ? req.query.mode.trim() : 'all';
    const idsParam = typeof req.query.ids === 'string' ? req.query.ids.trim() : '';

    let questions = (await getQuestions()).filter(isValidQuestion);

    if (mode === 'wrong' && idsParam) {
      const idSet = new Set(idsParam.split(',').map((s) => s.trim()).filter(Boolean));
      questions = questions.filter((q) => idSet.has(q.id));
    } else if (topic && topic !== 'Tất cả') {
      questions = questions.filter((q) => q.topic === topic);
    }

    if (mode === 'random') {
      questions = shuffleArray(questions);
    }

    res.json({
      questions: questions.map((q) => toPublicQuestion(q)),
    });
  } catch (err) {
    console.error('Practice load error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách câu hỏi ôn tập.' });
  }
});

app.post('/api/practice/check', async (req: Request, res: Response) => {
  try {
    const { questionId, selectedOption } = req.body as { questionId?: string; selectedOption?: string };
    if (!questionId || !selectedOption || !['A', 'B', 'C', 'D'].includes(selectedOption)) {
      res.status(400).json({ error: 'Dữ liệu kiểm tra đáp án không hợp lệ.' });
      return;
    }

    const question = await getQuestionById(questionId);
    if (!question || !isValidQuestion(question)) {
      res.status(404).json({ error: 'Không tìm thấy câu hỏi hợp lệ.' });
      return;
    }

    const isCorrect = question.correctAnswer === selectedOption;
    await incrementQuestionStats([{ questionId: question.id, isCorrect }]);

    res.json({
      questionId: question.id,
      selectedOption: selectedOption as OptionKey,
      isCorrect,
      correctAnswer: question.correctAnswer as OptionKey,
      explanation: question.explanation || 'Đáp án đúng theo ngân hàng câu hỏi.',
      keyTakeaway: question.keyTakeaway || '',
    });
  } catch (err) {
    console.error('Practice check error:', err);
    res.status(500).json({ error: 'Không thể kiểm tra đáp án lúc này.' });
  }
});

app.post('/api/exam/start', async (req: Request, res: Response) => {
  try {
    const { studentName, studentClass } = req.body as { studentName?: string; studentClass?: string };
    const cleanName = (studentName ?? '').trim();
    const cleanClass = (studentClass ?? '').trim();

    if (!cleanName || !cleanClass) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ Họ và tên và Lớp trước khi bắt đầu làm bài.' });
      return;
    }

    const [allQuestions, config] = await Promise.all([getQuestions(), getExamConfig()]);
    const validQuestions = allQuestions.filter(isValidQuestion);

    if (validQuestions.length < EXAM_QUESTION_COUNT) {
      res.status(400).json({
        error: `Ngân hàng hiện chỉ có ${validQuestions.length} câu hỏi hợp lệ (cần tối thiểu ${EXAM_QUESTION_COUNT} câu). Vui lòng nhờ giáo viên bổ sung câu hỏi trước khi thi thử.`,
      });
      return;
    }

    const chosen = (config.shuffleQuestions ? shuffleArray(validQuestions) : validQuestions).slice(
      0,
      EXAM_QUESTION_COUNT
    );

    const sessionId = `exam-${crypto.randomUUID()}`;
    const startedAtMs = Date.now();
    const durationMinutes = config.examDurationMinutes || 15;
    const expiresAtMs = startedAtMs + durationMinutes * 60 * 1000;

    const items: StoredExamSessionItem[] = chosen.map((q, idx) => {
      const letters: OptionKey[] = ['A', 'B', 'C', 'D'];
      const sourceOrder: OptionKey[] = config.shuffleOptions ? shuffleArray(letters) : letters;
      const optionMap: StoredOptionMapping = {
        A: sourceOrder[0],
        B: sourceOrder[1],
        C: sourceOrder[2],
        D: sourceOrder[3],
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

    const session: StoredExamSession = {
      sessionId,
      studentName: cleanName,
      studentClass: cleanClass,
      startedAt: new Date(startedAtMs).toISOString(),
      expiresAt: new Date(expiresAtMs).toISOString(),
      durationMinutes,
      submitted: false,
      items,
    };

    await saveExamSession(session);

    const questionById = new Map(chosen.map((q) => [q.id, q]));
    const publicQuestions: PublicQuestion[] = items.map((item) => {
      const orig = questionById.get(item.questionId)!;
      return toPublicQuestion(orig, item.displayedOptions);
    });

    const responseSession: ActiveExamSession = {
      sessionId,
      examToken: sealExamSession(session),
      studentName: cleanName,
      studentClass: cleanClass,
      startedAt: session.startedAt,
      expiresAt: session.expiresAt,
      durationMinutes,
      questions: publicQuestions,
    };

    res.json(responseSession);
  } catch (err) {
    console.error('Exam start error:', err);
    res.status(500).json({ error: 'Không thể khởi tạo đề kiểm tra lúc này.' });
  }
});

app.get('/api/exam/session/:sessionId', async (req: Request, res: Response) => {
  try {
    const sessionId = String(req.params.sessionId ?? '');
    const tokenParam = typeof req.query.token === 'string' ? req.query.token : '';
    let session = await getExamSession(sessionId);
    if (!session && tokenParam) {
      const unsealed = unsealExamSession(tokenParam);
      if (unsealed && unsealed.sessionId === sessionId) {
        session = unsealed;
      }
    }
    if (!session) {
      res.status(404).json({ error: 'Không tìm thấy phiên kiểm tra.' });
      return;
    }

    if (session.submitted) {
      const existingResult = await getExamResultBySessionId(sessionId);
      res.json({ submitted: true, result: existingResult });
      return;
    }

    const allQuestions = await getQuestions();
    const qMap = new Map(allQuestions.map((q) => [q.id, q]));
    const publicQuestions: PublicQuestion[] = session.items
      .map((item) => {
        const orig = qMap.get(item.questionId);
        if (!orig) return null;
        return toPublicQuestion(orig, item.displayedOptions);
      })
      .filter((q): q is PublicQuestion => Boolean(q));

    res.json({
      submitted: false,
      session: {
        sessionId: session.sessionId,
        examToken: tokenParam || sealExamSession(session),
        studentName: session.studentName,
        studentClass: session.studentClass,
        startedAt: session.startedAt,
        expiresAt: session.expiresAt,
        durationMinutes: session.durationMinutes,
        questions: publicQuestions,
      } satisfies ActiveExamSession,
    });
  } catch (err) {
    console.error('Session restore error:', err);
    res.status(500).json({ error: 'Không thể khôi phục bài kiểm tra.' });
  }
});

app.post('/api/exam/submit', async (req: Request, res: Response) => {
  try {
    const { sessionId, examToken, answers } = req.body as {
      sessionId?: string;
      examToken?: string;
      answers?: Record<string, string | null>;
    };

    if (!sessionId) {
      res.status(400).json({ error: 'Thiếu mã phiên kiểm tra.' });
      return;
    }

    let session = await getExamSession(sessionId);
    if (!session && examToken) {
      const unsealed = unsealExamSession(examToken);
      if (unsealed && unsealed.sessionId === sessionId) {
        session = unsealed;
      }
    }
    if (!session) {
      res.status(404).json({ error: 'Phiên kiểm tra không tồn tại.' });
      return;
    }

    // Grade strictly once
    if (session.submitted) {
      const existing = await getExamResultBySessionId(sessionId);
      if (existing) {
        res.json(existing);
        return;
      }
    }

    session.submitted = true;
    await saveExamSession(session);

    const allQuestions = await getQuestions();
    const qMap = new Map(allQuestions.map((q) => [q.id, q]));

    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    const statsUpdates: Array<{ questionId: string; isCorrect: boolean }> = [];

    const details: GradedQuestionDetail[] = session.items.map((item) => {
      const orig = qMap.get(item.questionId);
      const rawSelected = answers?.[item.questionId] ?? null;
      const selectedOption: OptionKey | null =
        rawSelected && ['A', 'B', 'C', 'D'].includes(rawSelected) ? (rawSelected as OptionKey) : null;

      const origCorrect = (orig?.correctAnswer || 'A') as OptionKey;
      const displayedCorrectLetter =
        (['A', 'B', 'C', 'D'] as OptionKey[]).find((letter) => item.optionMap[letter] === origCorrect) ?? 'A';

      let isCorrect = false;
      if (!selectedOption) {
        unansweredCount += 1;
        statsUpdates.push({ questionId: item.questionId, isCorrect: false });
      } else {
        const mappedChosenOrig = item.optionMap[selectedOption];
        isCorrect = mappedChosenOrig === origCorrect;
        if (isCorrect) {
          correctCount += 1;
        } else {
          wrongCount += 1;
        }
        statsUpdates.push({ questionId: item.questionId, isCorrect });
      }

      return {
        questionId: item.questionId,
        order: item.order,
        content: orig?.content ?? 'Câu hỏi đã được cập nhật',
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

    const totalQuestions = session.items.length || EXAM_QUESTION_COUNT;
    const score = Math.round((correctCount / totalQuestions) * 10 * 100) / 100;
    const accuracyPercent = Math.round((correctCount / totalQuestions) * 100 * 10) / 10;
    const nowMs = Date.now();
    const startedMs = new Date(session.startedAt).getTime();
    const maxSeconds = session.durationMinutes * 60;
    const timeSpentSeconds = Math.min(maxSeconds, Math.max(1, Math.round((nowMs - startedMs) / 1000)));

    const result: ExamResult = {
      id: `res-${crypto.randomUUID().slice(0, 10)}`,
      sessionId: session.sessionId,
      studentName: session.studentName,
      studentClass: session.studentClass,
      score,
      totalQuestions,
      correctCount,
      wrongCount,
      unansweredCount,
      accuracyPercent,
      timeSpentSeconds,
      durationMinutes: session.durationMinutes,
      submittedAt: new Date(nowMs).toISOString(),
      encouragement: computeEncouragement(score),
      details,
    };

    await Promise.all([saveExamResult(result), incrementQuestionStats(statsUpdates)]);

    res.json(result);
  } catch (err) {
    console.error('Exam submit error:', err);
    res.status(500).json({ error: 'Không thể chấm bài kiểm tra lúc này.' });
  }
});

app.get('/api/history', async (req: Request, res: Response) => {
  try {
    const nameFilter = typeof req.query.studentName === 'string' ? req.query.studentName.trim().toLowerCase() : '';
    const classFilter = typeof req.query.studentClass === 'string' ? req.query.studentClass.trim().toLowerCase() : '';

    let results = await getExamResults();
    if (nameFilter) {
      results = results.filter((r) => r.studentName.toLowerCase().includes(nameFilter));
    }
    if (classFilter) {
      results = results.filter((r) => r.studentClass.toLowerCase().includes(classFilter));
    }

    res.json({ results });
  } catch (err) {
    console.error('History error:', err);
    res.status(500).json({ error: 'Không thể tải lịch sử học tập.' });
  }
});

app.get('/api/templates/:format', async (req: Request, res: Response) => {
  try {
    const format = String(req.params.format ?? 'xlsx').toLowerCase();
    if (!['txt', 'csv', 'json', 'xlsx'].includes(format)) {
      res.status(400).json({ error: 'Định dạng tệp mẫu không hợp lệ.' });
      return;
    }
    const { generateTemplateFile } = await import('./parser.ts');
    const file = generateTemplateFile(format);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.data);
  } catch (err) {
    console.error('Template error:', err);
    res.status(500).json({ error: 'Không thể tạo tệp mẫu lúc này.' });
  }
});

// ---------- Teacher Auth Routes ----------

app.get('/api/auth/status', async (_req: Request, res: Response) => {
  try {
    const status = await getTeacherAuthStatus();
    res.json(status);
  } catch (err) {
    console.error('Auth status error:', err);
    res.status(500).json({ error: 'Không thể kiểm tra trạng thái xác thực giáo viên.' });
  }
});

app.post('/api/auth/setup', async (req: Request, res: Response) => {
  try {
    const { name, email, password } = req.body as { name?: string; email?: string; password?: string };
    const token = await setupInitialTeacher(name ?? '', email ?? '', password ?? '');
    res.json({
      token,
      name: (name ?? '').trim() || 'Giáo viên Tin học 11',
      email: (email ?? '').trim() || 'giaovien@tinhoc11.edu.vn',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Không thể thiết lập tài khoản giáo viên.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    const result = await loginTeacher(password ?? '', email);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Đăng nhập không thành công.';
    res.status(401).json({ error: message });
  }
});

app.get('/api/auth/me', requireTeacherAuth, (req: AuthenticatedTeacherRequest, res: Response) => {
  res.json({ teacher: req.teacher });
});

// ---------- Teacher Protected Management Routes ----------

app.get('/api/teacher/questions', requireTeacherAuth, async (_req: Request, res: Response) => {
  try {
    const questions = await getQuestions();
    res.json({ questions });
  } catch (err) {
    console.error('Teacher questions error:', err);
    res.status(500).json({ error: 'Không thể tải ngân hàng câu hỏi.' });
  }
});

app.post('/api/teacher/upload', requireTeacherAuth, upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Vui lòng chọn tệp câu hỏi để tải lên.' });
      return;
    }
    const existing = await getQuestions();
    const { parseQuestionFile } = await import('./parser.ts');
    const parsed = await parseQuestionFile(req.file.buffer, req.file.originalname, existing);
    res.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Không thể đọc và phân tích tệp câu hỏi.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/teacher/questions/publish', requireTeacherAuth, async (req: Request, res: Response) => {
  try {
    const { mode, questions } = req.body as { mode?: 'append' | 'replace'; questions?: Question[] };
    if (!Array.isArray(questions) || questions.length === 0) {
      res.status(400).json({ error: 'Danh sách câu hỏi xuất bản không được rỗng.' });
      return;
    }

    const existing = mode === 'replace' ? [] : await getQuestions();
    const existingNorm = new Set(
      existing.map((q) => q.content.toLowerCase().replace(/\s+/g, ' ').trim()).filter(Boolean)
    );
    const batchNorm = new Set<string>();

    const sanitized: Question[] = questions.map((q) => {
      const prepared: Question = {
        id: q.id || `q-${crypto.randomUUID().slice(0, 8)}`,
        content: String(q.content ?? '').trim(),
        options: {
          A: String(q.options?.A ?? '').trim(),
          B: String(q.options?.B ?? '').trim(),
          C: String(q.options?.C ?? '').trim(),
          D: String(q.options?.D ?? '').trim(),
        },
        correctAnswer: ['A', 'B', 'C', 'D'].includes(q.correctAnswer) ? q.correctAnswer : '',
        explanation: String(q.explanation ?? '').trim(),
        keyTakeaway: String(q.keyTakeaway ?? '').trim(),
        topic: String(q.topic ?? 'Kiến thức chung').trim() || 'Kiến thức chung',
        difficulty:
          q.difficulty === 'Thông hiểu' || q.difficulty === 'Vận dụng' ? q.difficulty : 'Nhận biết',
        codeSnippet: q.codeSnippet ? String(q.codeSnippet) : undefined,
        imageUrl: q.imageUrl ? String(q.imageUrl) : undefined,
        isSample: false,
        wrongCount: q.wrongCount ?? 0,
        attemptCount: q.attemptCount ?? 0,
        createdAt: q.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      return validateQuestionLite(prepared, existingNorm, batchNorm);
    });

    if (mode === 'replace') {
      await replaceAllQuestions(sanitized);
    } else {
      await appendQuestions(sanitized);
    }

    const all = await getQuestions();
    res.json({ savedCount: sanitized.length, totalCount: all.length, questions: all });
  } catch (err) {
    console.error('Publish error:', err);
    res.status(500).json({ error: 'Không thể lưu và xuất bản ngân hàng câu hỏi.' });
  }
});

app.post('/api/teacher/questions', requireTeacherAuth, async (req: Request, res: Response) => {
  try {
    const body = req.body as Partial<Question>;
    const existing = await getQuestions();
    const existingNorm = new Set(existing.map((q) => q.content.toLowerCase().replace(/\s+/g, ' ').trim()));
    const prepared: Question = {
      id: `q-${crypto.randomUUID().slice(0, 8)}`,
      content: String(body.content ?? '').trim(),
      options: {
        A: String(body.options?.A ?? '').trim(),
        B: String(body.options?.B ?? '').trim(),
        C: String(body.options?.C ?? '').trim(),
        D: String(body.options?.D ?? '').trim(),
      },
      correctAnswer:
        body.correctAnswer && ['A', 'B', 'C', 'D'].includes(body.correctAnswer) ? body.correctAnswer : '',
      explanation: String(body.explanation ?? '').trim(),
      keyTakeaway: String(body.keyTakeaway ?? '').trim(),
      topic: String(body.topic ?? 'Kiến thức chung').trim() || 'Kiến thức chung',
      difficulty:
        body.difficulty === 'Thông hiểu' || body.difficulty === 'Vận dụng' ? body.difficulty : 'Nhận biết',
      codeSnippet: body.codeSnippet ? String(body.codeSnippet) : undefined,
      imageUrl: body.imageUrl ? String(body.imageUrl) : undefined,
      isSample: false,
      wrongCount: 0,
      attemptCount: 0,
      createdAt: new Date().toISOString(),
    };
    const validated = validateQuestionLite(prepared, existingNorm, new Set());
    await upsertQuestion(validated);
    res.json({ question: validated });
  } catch (err) {
    console.error('Add question error:', err);
    res.status(500).json({ error: 'Không thể thêm câu hỏi mới.' });
  }
});

app.put('/api/teacher/questions/:id', requireTeacherAuth, async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id ?? '');
    const existing = await getQuestionById(id);
    if (!existing) {
      res.status(404).json({ error: 'Không tìm thấy câu hỏi cần cập nhật.' });
      return;
    }
    const body = req.body as Partial<Question>;
    const all = await getQuestions();
    const otherNorm = new Set(
      all
        .filter((q) => q.id !== id)
        .map((q) => q.content.toLowerCase().replace(/\s+/g, ' ').trim())
    );

    const updated: Question = {
      ...existing,
      content: body.content !== undefined ? String(body.content).trim() : existing.content,
      options: body.options
        ? {
            A: String(body.options.A ?? '').trim(),
            B: String(body.options.B ?? '').trim(),
            C: String(body.options.C ?? '').trim(),
            D: String(body.options.D ?? '').trim(),
          }
        : existing.options,
      correctAnswer:
        body.correctAnswer !== undefined
          ? ['A', 'B', 'C', 'D'].includes(body.correctAnswer)
            ? body.correctAnswer
            : ''
          : existing.correctAnswer,
      explanation: body.explanation !== undefined ? String(body.explanation).trim() : existing.explanation,
      keyTakeaway: body.keyTakeaway !== undefined ? String(body.keyTakeaway).trim() : existing.keyTakeaway,
      topic: body.topic !== undefined ? String(body.topic).trim() || 'Kiến thức chung' : existing.topic,
      difficulty:
        body.difficulty === 'Thông hiểu' || body.difficulty === 'Vận dụng' || body.difficulty === 'Nhận biết'
          ? body.difficulty
          : existing.difficulty,
      codeSnippet: body.codeSnippet !== undefined ? (body.codeSnippet ? String(body.codeSnippet) : undefined) : existing.codeSnippet,
      imageUrl: body.imageUrl !== undefined ? (body.imageUrl ? String(body.imageUrl) : undefined) : existing.imageUrl,
      isSample: body.isSample !== undefined ? Boolean(body.isSample) : existing.isSample,
      updatedAt: new Date().toISOString(),
    };

    const validated = validateQuestionLite(updated, otherNorm, new Set());
    await upsertQuestion(validated);
    res.json({ question: validated });
  } catch (err) {
    console.error('Update question error:', err);
    res.status(500).json({ error: 'Không thể cập nhật câu hỏi.' });
  }
});

app.delete('/api/teacher/questions/:id', requireTeacherAuth, async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id ?? '');
    await deleteQuestion(id);
    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete question error:', err);
    res.status(500).json({ error: 'Không thể xóa câu hỏi.' });
  }
});

app.delete('/api/teacher/questions-sample', requireTeacherAuth, async (_req: Request, res: Response) => {
  try {
    const removedCount = await deleteSampleQuestions();
    res.json({ removedCount });
  } catch (err) {
    console.error('Delete sample error:', err);
    res.status(500).json({ error: 'Không thể xóa dữ liệu câu hỏi mẫu.' });
  }
});

app.post('/api/teacher/ai-suggest', requireTeacherAuth, async (req: Request, res: Response) => {
  try {
    const { content, options, correctAnswer, topic, codeSnippet } = req.body as Partial<Question>;
    if (!content || !options || !correctAnswer) {
      res.status(400).json({ error: 'Thiếu nội dung câu hỏi, phương án hoặc đáp án đúng.' });
      return;
    }
    const { suggestQuestionExplanation } = await import('./ai.ts');
    const suggestion = await suggestQuestionExplanation({
      content,
      options,
      correctAnswer,
      topic: topic ?? 'Kiến thức chung',
      codeSnippet,
    });
    res.json(suggestion);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Không thể tạo đề xuất từ dịch vụ AI.';
    res.status(400).json({ error: message });
  }
});

app.get('/api/teacher/settings', requireTeacherAuth, async (_req: Request, res: Response) => {
  try {
    const config = await getExamConfig();
    res.json(config);
  } catch (err) {
    console.error('Get settings error:', err);
    res.status(500).json({ error: 'Không thể tải cấu hình kiểm tra.' });
  }
});

app.put('/api/teacher/settings', requireTeacherAuth, async (req: Request, res: Response) => {
  try {
    const body = req.body as { examDurationMinutes?: number; shuffleQuestions?: boolean; shuffleOptions?: boolean };
    const saved = await saveExamConfig({
      examDurationMinutes: Number(body.examDurationMinutes ?? 15),
      shuffleQuestions: Boolean(body.shuffleQuestions),
      shuffleOptions: Boolean(body.shuffleOptions),
    });
    res.json(saved);
  } catch (err) {
    console.error('Save settings error:', err);
    res.status(500).json({ error: 'Không thể lưu cấu hình kiểm tra.' });
  }
});

app.get('/api/teacher/results', requireTeacherAuth, async (_req: Request, res: Response) => {
  try {
    const [results, questions] = await Promise.all([getExamResults(), getQuestions()]);
    const hardestQuestions = questions
      .filter((q) => (q.attemptCount ?? 0) > 0)
      .map((q) => {
        const attempts = q.attemptCount ?? 0;
        const wrongs = q.wrongCount ?? 0;
        const wrongRate = attempts > 0 ? Math.round((wrongs / attempts) * 100) : 0;
        return {
          id: q.id,
          content: q.content,
          topic: q.topic,
          difficulty: q.difficulty,
          attemptCount: attempts,
          wrongCount: wrongs,
          wrongRate,
        };
      })
      .sort((a, b) => b.wrongRate - a.wrongRate || b.wrongCount - a.wrongCount)
      .slice(0, 10);

    res.json({ results, hardestQuestions });
  } catch (err) {
    console.error('Teacher results error:', err);
    res.status(500).json({ error: 'Không thể tải bảng điểm và thống kê học sinh.' });
  }
});

app.get('/api/teacher/results/export', requireTeacherAuth, async (req: Request, res: Response) => {
  try {
    const XLSX = await import('xlsx');
    const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    let results = await getExamResults();
    if (query) {
      results = results.filter(
        (r) =>
          r.studentName.toLowerCase().includes(query) ||
          r.studentClass.toLowerCase().includes(query)
      );
    }

    const rows = results.map((r, index) => ({
      STT: index + 1,
      'Họ và tên': r.studentName,
      Lớp: r.studentClass,
      'Điểm (Thang 10)': r.score,
      'Số câu đúng': r.correctCount,
      'Số câu sai': r.wrongCount,
      'Chưa trả lời': r.unansweredCount,
      'Tỉ lệ chính xác (%)': r.accuracyPercent,
      'Thời gian làm (giây)': r.timeSpentSeconds,
      'Nhận xét': r.encouragement,
      'Ngày giờ nộp': new Date(r.submittedAt).toLocaleString('vi-VN'),
    }));

    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ 'Thông báo': 'Chưa có dữ liệu bài thi' }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'BangDiem_TinHoc11');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="bang_diem_tin_hoc_11.xlsx"');
    res.send(buffer);
  } catch (err) {
    console.error('Export Excel error:', err);
    res.status(500).json({ error: 'Không thể xuất bảng điểm Excel.' });
  }
});

// Error handler for Multer / JSON parsing errors
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled API error:', err);
  res.status(400).json({ error: err.message || 'Yêu cầu không hợp lệ.' });
});

export default app;
