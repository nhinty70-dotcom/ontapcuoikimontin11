import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Flag,
  Send,
} from 'lucide-react';
import type { ActiveExamSession, ExamResult, OptionKey } from '../types.ts';
import {
  restoreBuiltinExamSession,
  startBuiltinExamSession,
  submitBuiltinExamSession,
} from '../utils/builtinFallback.ts';
import {
  addPracticeWrongIds,
  appendStoredExamHistory,
  clearActiveExamProgress,
  getActiveExamProgress,
  getStoredStudentProfile,
  saveActiveExamProgress,
  saveStoredStudentProfile,
} from '../utils/storage.ts';
import { SafeQuestionBody } from './SafeQuestionBody.tsx';

interface ExamViewProps {
  validQuestionCount: number;
  defaultDurationMinutes: number;
  onExamSubmitted: (result: ExamResult) => void;
  onCancel: () => void;
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ExamView({
  validQuestionCount,
  defaultDurationMinutes,
  onExamSubmitted,
  onCancel,
}: ExamViewProps) {
  const initialProfile = getStoredStudentProfile();
  const [studentName, setStudentName] = useState(initialProfile.studentName);
  const [studentClass, setStudentClass] = useState(initialProfile.studentClass);

  const [session, setSession] = useState<ActiveExamSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, OptionKey | null>>({});
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(defaultDurationMinutes * 60);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState(true);

  const submittedOnceRef = useRef(false);

  // Restore unfinished exam session on mount / reload
  useEffect(() => {
    const saved = getActiveExamProgress();
    if (!saved?.sessionId) {
      setRestoring(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        if (saved.sessionId.startsWith('local-exam-')) {
          const restored = restoreBuiltinExamSession(saved.sessionId);
          if (restored && !cancelled) {
            setSession(restored);
            setAnswers(saved.answers ?? {});
            setFlaggedIds(saved.flaggedIds ?? []);
            setCurrentIndex(
              Math.min(saved.currentIndex ?? 0, Math.max(0, restored.questions.length - 1))
            );
            const diffSec = Math.max(
              0,
              Math.floor((new Date(restored.expiresAt).getTime() - Date.now()) / 1000)
            );
            setRemainingSeconds(diffSec);
          } else {
            clearActiveExamProgress();
          }
          if (!cancelled) setRestoring(false);
          return;
        }

        const tokenQuery = saved.examToken ? `?token=${encodeURIComponent(saved.examToken)}` : '';
        const res = await fetch(`/api/exam/session/${encodeURIComponent(saved.sessionId)}${tokenQuery}`);
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          clearActiveExamProgress();
          if (!cancelled) setRestoring(false);
          return;
        }
        const data = (await res.json()) as {
          submitted: boolean;
          session?: ActiveExamSession;
          result?: ExamResult;
        };
        if (cancelled) return;

        if (data.submitted && data.result) {
          clearActiveExamProgress();
          onExamSubmitted(data.result);
          return;
        }
        if (data.session) {
          setSession(data.session);
          setAnswers(saved.answers ?? {});
          setFlaggedIds(saved.flaggedIds ?? []);
          setCurrentIndex(
            Math.min(saved.currentIndex ?? 0, Math.max(0, data.session.questions.length - 1))
          );
          const diffSec = Math.max(
            0,
            Math.floor((new Date(data.session.expiresAt).getTime() - Date.now()) / 1000)
          );
          setRemainingSeconds(diffSec);
        }
      } catch {
        // Keep silent if offline
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [onExamSubmitted]);

  // Persist local progress on every answer/flag/navigation change
  useEffect(() => {
    if (!session) return;
    saveActiveExamProgress({
      sessionId: session.sessionId,
      examToken: session.examToken,
      answers,
      flaggedIds,
      currentIndex,
    });
  }, [session, answers, flaggedIds, currentIndex]);

  const handleSubmitExam = useCallback(async () => {
    if (!session || submittedOnceRef.current) return;
    submittedOnceRef.current = true;
    setSubmitting(true);
    setShowConfirmModal(false);
    setError('');

    try {
      let result: ExamResult | null = null;
      if (!session.sessionId.startsWith('local-exam-')) {
        try {
          const res = await fetch('/api/exam/submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionId: session.sessionId,
              examToken: session.examToken,
              answers,
            }),
          });
          const contentType = res.headers.get('content-type') || '';
          if (res.ok && contentType.includes('application/json')) {
            result = (await res.json()) as ExamResult;
          }
        } catch {
          // Fallback below if built-in questions were used
        }
      }

      if (!result) {
        result = submitBuiltinExamSession(session.sessionId, answers, session.questions, {
          studentName: session.studentName,
          studentClass: session.studentClass,
          startedAt: session.startedAt,
          durationMinutes: session.durationMinutes,
        });
      }

      clearActiveExamProgress();
      appendStoredExamHistory(result);
      const wrongIds = result.details.filter((d) => !d.isCorrect).map((d) => d.questionId);
      if (wrongIds.length > 0) {
        addPracticeWrongIds(wrongIds);
      }
      onExamSubmitted(result);
    } catch (err) {
      submittedOnceRef.current = false;
      setError(err instanceof Error ? err.message : 'Lỗi khi nộp bài kiểm tra.');
    } finally {
      setSubmitting(false);
    }
  }, [session, answers, onExamSubmitted]);

  // Live countdown timer & auto-submit at 0
  useEffect(() => {
    if (!session) return;
    const interval = window.setInterval(() => {
      const left = Math.max(
        0,
        Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000)
      );
      setRemainingSeconds(left);
      if (left <= 0 && !submittedOnceRef.current) {
        window.clearInterval(interval);
        void handleSubmitExam();
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [session, handleSubmitExam]);

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = studentName.trim();
    const cleanClass = studentClass.trim();
    if (!cleanName || !cleanClass) {
      setError('Vui lòng nhập đầy đủ Họ và tên và Lớp.');
      return;
    }

    setLoading(true);
    setError('');
    submittedOnceRef.current = false;

    try {
      saveStoredStudentProfile(cleanName, cleanClass);
      let nextSession: ActiveExamSession | null = null;
      try {
        const res = await fetch('/api/exam/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentName: cleanName, studentClass: cleanClass }),
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          nextSession = (await res.json()) as ActiveExamSession;
        } else if (res.status === 400 && contentType.includes('application/json')) {
          const errBody = (await res.json()) as { error?: string };
          throw new Error(errBody.error || 'Không thể tạo đề kiểm tra.');
        }
      } catch (innerErr) {
        if (innerErr instanceof Error && innerErr.message.includes('Ngân hàng hiện chỉ có')) {
          throw innerErr;
        }
      }

      if (!nextSession) {
        nextSession = startBuiltinExamSession(cleanName, cleanClass, defaultDurationMinutes);
      }

      setSession(nextSession);
      setAnswers({});
      setFlaggedIds([]);
      setCurrentIndex(0);
      const diffSec = Math.max(
        1,
        Math.floor((new Date(nextSession.expiresAt).getTime() - Date.now()) / 1000)
      );
      setRemainingSeconds(diffSec);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể bắt đầu kiểm tra.');
    } finally {
      setLoading(false);
    }
  };

  const toggleFlag = (questionId: string) => {
    setFlaggedIds((prev) =>
      prev.includes(questionId) ? prev.filter((id) => id !== questionId) : [...prev, questionId]
    );
  };

  if (restoring) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-slate-500 dark:text-slate-400">
        Đang kiểm tra phiên làm bài trên thiết bị...
      </div>
    );
  }

  // Pre-exam registration screen
  if (!session) {
    const enoughQuestions = validQuestionCount >= 14;
    return (
      <div className="max-w-2xl mx-auto py-4 space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-sm font-medium text-blue-600 dark:text-blue-400">
              Kiểm tra thử cuối học kì
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              Thông tin thí sinh
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Hệ thống sẽ lấy ngẫu nhiên đúng 14 câu hỏi khác nhau từ ngân hàng. Kết quả và giải thích chỉ hiển thị sau khi nộp bài.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-y border-slate-200 dark:border-slate-800 text-sm">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Số lượng câu</p>
              <p className="mt-1 font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                14 câu trắc nghiệm
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Thời gian làm bài</p>
              <p className="mt-1 font-semibold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                {defaultDurationMinutes} phút
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Thang điểm chấm</p>
              <p className="mt-1 font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                10 điểm (2 số thập phân)
              </p>
            </div>
          </div>

          {!enoughQuestions && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 flex items-start gap-3 text-sm text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="font-semibold">Ngân hàng chưa đủ 14 câu hỏi hợp lệ</p>
                <p className="mt-1">
                  Hiện có {validQuestionCount} câu hợp lệ. Vui lòng nhờ giáo viên bổ sung đủ tối thiểu 14 câu trong mục Quản trị để tạo đề kiểm tra.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleStartExam} className="space-y-4">
            <div>
              <label
                htmlFor="studentName"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Họ và tên học sinh
              </label>
              <input
                id="studentName"
                type="text"
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Ví dụ: Nguyễn Minh Anh"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label
                htmlFor="studentClass"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Lớp
              </label>
              <input
                id="studentClass"
                type="text"
                required
                value={studentClass}
                onChange={(e) => setStudentClass(e.target.value)}
                placeholder="Ví dụ: 11A1"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                Quay lại
              </button>

              <button
                type="submit"
                disabled={loading || !enoughQuestions}
                className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                {loading ? 'Đang khởi tạo đề...' : 'Bắt đầu làm bài (14 câu)'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Active Exam Interface
  const totalQ = session.questions.length;
  const currentQ = session.questions[currentIndex];
  const answeredCount = session.questions.filter((q) => Boolean(answers[q.id])).length;
  const isFlagged = currentQ ? flaggedIds.includes(currentQ.id) : false;
  const lowTimeWarning = remainingSeconds <= 120;

  const requestSubmit = () => {
    if (answeredCount < totalQ) {
      setShowConfirmModal(true);
    } else {
      void handleSubmitExam();
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Exam Status & Timer Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="font-semibold text-slate-900 dark:text-white">
              {session.studentName}
            </span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="text-slate-600 dark:text-slate-300">Lớp {session.studentClass}</span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="text-slate-600 dark:text-slate-300 tabular-nums">
              Đã làm <strong className="text-blue-600 dark:text-blue-400">{answeredCount}</strong>/{totalQ}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border font-mono text-sm font-bold tabular-nums ${
                lowTimeWarning
                  ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatTimer(remainingSeconds)}</span>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={requestSubmit}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'Đang chấm...' : 'Nộp bài'}</span>
            </button>
          </div>
        </div>

        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-600 to-violet-600 transition-all duration-300"
            style={{ width: `${Math.round((answeredCount / totalQ) * 100)}%` }}
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Two-zone exam workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Question Stage */}
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          {currentQ && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-semibold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  Câu {currentIndex + 1} / {totalQ}
                </span>

                <button
                  type="button"
                  onClick={() => toggleFlag(currentQ.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isFlagged
                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>{isFlagged ? 'Đã đánh dấu xem lại' : 'Đánh dấu xem lại'}</span>
                </button>
              </div>

              <SafeQuestionBody
                content={currentQ.content}
                codeSnippet={currentQ.codeSnippet}
                imageUrl={currentQ.imageUrl}
                topic={currentQ.topic}
                difficulty={currentQ.difficulty}
              />

              <div className="grid grid-cols-1 gap-3 pt-2">
                {(['A', 'B', 'C', 'D'] as OptionKey[]).map((letter) => {
                  const isChosen = answers[currentQ.id] === letter;
                  return (
                    <button
                      key={letter}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => ({
                          ...prev,
                          [currentQ.id]: letter,
                        }))
                      }
                      className={`w-full text-left p-4 rounded-xl border transition-all duration-150 flex items-start gap-3.5 cursor-pointer ${
                        isChosen
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-400 text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold font-mono shrink-0 mt-0.5 ${
                          isChosen
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {letter}
                      </span>
                      <span className="text-sm sm:text-base leading-relaxed break-words">
                        {currentQ.options[letter]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Câu trước</span>
                </button>

                {currentIndex < totalQ - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((i) => Math.min(totalQ - 1, i + 1))}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <span>Câu tiếp theo</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={requestSubmit}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Send className="w-4 h-4" />
                    <span>Nộp bài kiểm tra</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Right: 14-question Navigator */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Bảng điều hướng câu hỏi (1–14)
          </h2>

          <div className="grid grid-cols-5 sm:grid-cols-7 lg:grid-cols-5 gap-2.5">
            {session.questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isDone = Boolean(answers[q.id]);
              const flagged = flaggedIds.includes(q.id);

              let btnStyle =
                'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300';
              if (flagged) {
                btnStyle =
                  'border-amber-400 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300';
              } else if (isDone) {
                btnStyle =
                  'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300';
              }
              if (isCurrent) {
                btnStyle += ' ring-2 ring-violet-600 dark:ring-violet-400';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  aria-label={`Câu ${idx + 1}${flagged ? ', đã đánh dấu xem lại' : isDone ? ', đã làm' : ', chưa làm'}`}
                  className={`relative h-11 rounded-xl border font-mono text-sm font-semibold tabular-nums flex items-center justify-center transition-all cursor-pointer ${btnStyle}`}
                >
                  <span>{idx + 1}</span>
                  {flagged && (
                    <Flag className="w-3 h-3 text-amber-600 dark:text-amber-400 absolute top-1 right-1" />
                  )}
                  {!flagged && isDone && (
                    <Check className="w-3 h-3 text-blue-600 dark:text-blue-400 absolute top-1 right-1" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2.5">
              <span className="w-4 h-4 rounded border border-violet-600 ring-1 ring-violet-600 inline-block shrink-0" />
              <span>Đang xem</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-4 h-4 rounded border border-blue-500 bg-blue-50 dark:bg-blue-950/50 inline-flex items-center justify-center shrink-0">
                <Check className="w-2.5 h-2.5 text-blue-600" />
              </span>
              <span>Đã chọn đáp án ({answeredCount})</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-4 h-4 rounded border border-amber-400 bg-amber-50 dark:bg-amber-950/50 inline-flex items-center justify-center shrink-0">
                <Flag className="w-2.5 h-2.5 text-amber-600" />
              </span>
              <span>Đánh dấu xem lại ({flaggedIds.length})</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-4 h-4 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 inline-block shrink-0" />
              <span>Chưa trả lời ({totalQ - answeredCount})</span>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modal for Incomplete Submission */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Xác nhận nộp bài sớm
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Bạn mới hoàn thành <strong className="tabular-nums">{answeredCount}/{totalQ}</strong> câu hỏi. Các câu chưa trả lời sẽ được tính là 0 điểm. Bạn có chắc chắn muốn nộp bài ngay không?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                Làm tiếp
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitExam()}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                Xác nhận nộp bài
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
