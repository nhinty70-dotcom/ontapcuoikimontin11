import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  RotateCcw,
  Shuffle,
  XCircle,
} from 'lucide-react';
import type { OptionKey, PracticeCheckResponse, PublicQuestion } from '../types.ts';
import {
  checkBuiltinPracticeAnswer,
  getBuiltinPracticeQuestions,
} from '../utils/builtinFallback.ts';
import {
  appendPracticeHistory,
  getPracticeWrongIds,
  updatePracticeWrongIds,
} from '../utils/storage.ts';
import { SafeQuestionBody } from './SafeQuestionBody.tsx';

type PracticeMode = 'all' | 'topic' | 'random' | 'wrong';

interface PracticeViewProps {
  topics: string[];
  initialTopic?: string;
  initialMode?: PracticeMode;
  initialWrongIds?: string[];
  onGoHome: () => void;
}

export function PracticeView({
  topics,
  initialTopic = 'Tất cả',
  initialMode = 'all',
  initialWrongIds,
  onGoHome,
}: PracticeViewProps) {
  const [mode, setMode] = useState<PracticeMode>(initialMode);
  const [selectedTopic, setSelectedTopic] = useState<string>(initialTopic);
  const [questions, setQuestions] = useState<PublicQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [checkedMap, setCheckedMap] = useState<Record<string, PracticeCheckResponse>>({});
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [finished, setFinished] = useState(false);
  const [wrongPoolIds, setWrongPoolIds] = useState<string[]>(() =>
    initialWrongIds && initialWrongIds.length > 0 ? initialWrongIds : getPracticeWrongIds()
  );

  const loadQuestions = useCallback(
    async (targetMode: PracticeMode, targetTopic: string, customIds?: string[]) => {
      setLoading(true);
      setError('');
      setFinished(false);
      setCurrentIndex(0);
      setCheckedMap({});

      try {
        const params = new URLSearchParams();
        params.set('mode', targetMode);
        if (targetMode === 'topic' && targetTopic && targetTopic !== 'Tất cả') {
          params.set('topic', targetTopic);
        }
        if (targetMode === 'wrong') {
          const ids = customIds ?? getPracticeWrongIds();
          setWrongPoolIds(ids);
          if (ids.length === 0) {
            setQuestions([]);
            setLoading(false);
            return;
          }
          params.set('ids', ids.join(','));
        }

        const res = await fetch(`/api/practice/questions?${params.toString()}`);
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          setQuestions(
            getBuiltinPracticeQuestions(
              targetMode,
              targetTopic,
              targetMode === 'wrong' ? (customIds ?? getPracticeWrongIds()) : undefined
            )
          );
          return;
        }
        const data = (await res.json()) as { questions?: PublicQuestion[]; error?: string };
        setQuestions(data.questions ?? []);
      } catch {
        setQuestions(
          getBuiltinPracticeQuestions(
            targetMode,
            targetTopic,
            targetMode === 'wrong' ? (customIds ?? getPracticeWrongIds()) : undefined
          )
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadQuestions(mode, selectedTopic, initialMode === 'wrong' ? wrongPoolIds : undefined);
  }, [mode, selectedTopic, loadQuestions, initialMode]);

  const handleModeSwitch = (nextMode: PracticeMode) => {
    setMode(nextMode);
    if (nextMode === 'topic' && selectedTopic === 'Tất cả' && topics.length > 0) {
      setSelectedTopic(topics[0]);
    }
  };

  const currentQuestion = questions[currentIndex];
  const currentChecked = currentQuestion ? checkedMap[currentQuestion.id] : undefined;

  const handleSelectOption = async (option: OptionKey) => {
    if (!currentQuestion || currentChecked || checking) return;
    setChecking(true);
    setError('');
    try {
      let result: PracticeCheckResponse | null = null;
      try {
        const res = await fetch('/api/practice/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ questionId: currentQuestion.id, selectedOption: option }),
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          result = (await res.json()) as PracticeCheckResponse;
        }
      } catch {
        // Fallback below
      }

      if (!result) {
        result = checkBuiltinPracticeAnswer(currentQuestion.id, option);
      }
      if (!result) {
        throw new Error('Không thể kiểm tra đáp án lúc này.');
      }

      setCheckedMap((prev) => ({ ...prev, [currentQuestion.id]: result }));
      const nextWrongIds = updatePracticeWrongIds(currentQuestion.id, result.isCorrect);
      setWrongPoolIds(nextWrongIds);
      appendPracticeHistory({
        id: `pr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        questionId: currentQuestion.id,
        topic: currentQuestion.topic,
        isCorrect: result.isCorrect,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi kiểm tra đáp án.');
    } finally {
      setChecking(false);
    }
  };

  const answeredList = Object.values(checkedMap);
  const totalAnswered = answeredList.length;
  const correctTotal = answeredList.filter((a) => a.isCorrect).length;
  const wrongTotal = answeredList.filter((a) => !a.isCorrect).length;
  const accuracy = totalAnswered > 0 ? Math.round((correctTotal / totalAnswered) * 100) : 0;
  const sessionWrongIds = answeredList.filter((a) => !a.isCorrect).map((a) => a.questionId);

  return (
    <div className="space-y-8 pb-12">
      {/* Mode selector & Topic bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Ôn tập kiến thức trắc nghiệm
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Kiểm tra kết quả và xem lời giải thích chi tiết ngay sau mỗi câu trả lời.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
          <button
            type="button"
            onClick={() => handleModeSwitch('all')}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === 'all'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Toàn bộ
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('topic')}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === 'topic'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Theo chủ đề
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('random')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === 'random'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>Ngẫu nhiên</span>
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('wrong')}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === 'wrong'
                ? 'bg-white dark:bg-slate-900 text-violet-600 dark:text-violet-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Câu đã sai ({wrongPoolIds.length})
          </button>
        </div>
      </div>

      {/* Topic Picker when mode === 'topic' */}
      {mode === 'topic' && topics.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
            Chọn chủ đề:
          </span>
          {topics.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSelectedTopic(t)}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedTopic === t
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-blue-400'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      {/* Progress & Live Stats Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-slate-300 tabular-nums">
            <span>
              Đã làm: <strong className="text-slate-900 dark:text-white">{totalAnswered}</strong> /{' '}
              {questions.length}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-600 dark:text-emerald-400">
              Đúng: <strong>{correctTotal}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-rose-600 dark:text-rose-400">
              Sai: <strong>{wrongTotal}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-blue-600 dark:text-blue-400">
              Chính xác: <strong>{accuracy}%</strong>
            </span>
          </div>

          {questions.length > 0 && !finished && (
            <span className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              Câu {currentIndex + 1} / {questions.length}
            </span>
          )}
        </div>

        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-blue-600 to-violet-600 transition-all duration-300"
            style={{
              width: `${questions.length > 0 ? Math.round((totalAnswered / questions.length) * 100) : 0}%`,
            }}
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Loading / Empty */}
      {loading && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-slate-500 dark:text-slate-400">
          Đang tải bộ câu hỏi ôn tập...
        </div>
      )}

      {!loading && questions.length === 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-4">
          <BookOpen className="w-10 h-10 text-blue-600 dark:text-blue-400 mx-auto" />
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            {mode === 'wrong'
              ? 'Tuyệt vời! Bạn không có câu hỏi nào cần ôn lại.'
              : 'Không tìm thấy câu hỏi phù hợp trong mục này.'}
          </p>
          <button
            type="button"
            onClick={() => handleModeSwitch('all')}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer whitespace-nowrap"
          >
            Ôn tập toàn bộ câu hỏi
          </button>
        </div>
      )}

      {/* Completion Summary */}
      {!loading && finished && questions.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-sm font-medium text-blue-600 dark:text-blue-400">Tổng kết phiên ôn tập</p>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
              Bạn đã hoàn thành {totalAnswered}/{questions.length} câu hỏi
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <p className="text-xs text-slate-500 dark:text-slate-400">Số câu đúng</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {correctTotal}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <p className="text-xs text-slate-500 dark:text-slate-400">Số câu sai</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                {wrongTotal}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <p className="text-xs text-slate-500 dark:text-slate-400">Tỉ lệ chính xác</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                {accuracy}%
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {sessionWrongIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMode('wrong');
                  void loadQuestions('wrong', 'Tất cả', sessionWrongIds);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Ôn tập lại {sessionWrongIds.length} câu sai</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadQuestions(mode, selectedTopic)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Làm lại lượt mới</span>
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              Quay về trang chủ
            </button>
          </div>
        </div>
      )}

      {/* Active Question Card */}
      {!loading && !finished && currentQuestion && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <SafeQuestionBody
            content={currentQuestion.content}
            codeSnippet={currentQuestion.codeSnippet}
            imageUrl={currentQuestion.imageUrl}
            topic={currentQuestion.topic}
            difficulty={currentQuestion.difficulty}
            isSample={currentQuestion.isSample}
            questionNumberLabel={`Câu ${currentIndex + 1} / ${questions.length}`}
          />

          <div className="grid grid-cols-1 gap-3 pt-2">
            {(['A', 'B', 'C', 'D'] as OptionKey[]).map((letter) => {
              const isSelected = currentChecked?.selectedOption === letter;
              const isCorrectOption = currentChecked?.correctAnswer === letter;

              let styleClass =
                'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/20 text-slate-800 dark:text-slate-100';

              if (currentChecked) {
                if (isCorrectOption) {
                  styleClass =
                    'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100';
                } else if (isSelected && !currentChecked.isCorrect) {
                  styleClass =
                    'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-950 dark:text-rose-100';
                } else {
                  styleClass =
                    'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 text-slate-500 dark:text-slate-400';
                }
              }

              return (
                <button
                  key={letter}
                  type="button"
                  disabled={Boolean(currentChecked) || checking}
                  onClick={() => void handleSelectOption(letter)}
                  className={`w-full text-left p-4 rounded-xl border transition-all duration-150 flex items-start justify-between gap-4 ${styleClass} ${
                    currentChecked ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold font-mono shrink-0 mt-0.5 ${
                        currentChecked && isCorrectOption
                          ? 'bg-emerald-600 text-white'
                          : currentChecked && isSelected && !currentChecked.isCorrect
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {letter}
                    </span>
                    <span className="text-sm sm:text-base leading-relaxed break-words">
                      {currentQuestion.options[letter]}
                    </span>
                  </div>

                  {currentChecked && isCorrectOption && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 mt-1">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Đáp án đúng</span>
                    </span>
                  )}
                  {currentChecked && isSelected && !currentChecked.isCorrect && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 shrink-0 mt-1">
                      <XCircle className="w-4 h-4" />
                      <span>Bạn chọn</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Instant Feedback & Explanation */}
          {currentChecked && (
            <div
              className={`rounded-xl border p-5 space-y-3 ${
                currentChecked.isCorrect
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-sm sm:text-base">
                {currentChecked.isCorrect ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="text-emerald-800 dark:text-emerald-200">
                      Chính xác! Bạn làm rất tốt!
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span className="text-rose-800 dark:text-rose-200">
                      Chưa chính xác. Đáp án đúng là {currentChecked.correctAnswer}.
                    </span>
                  </>
                )}
              </div>

              <div className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed space-y-1.5">
                <p>
                  <strong className="text-slate-900 dark:text-white">Giải thích: </strong>
                  {currentChecked.explanation}
                </p>
                {currentChecked.keyTakeaway && (
                  <p className="text-slate-600 dark:text-slate-300">
                    <strong className="text-slate-900 dark:text-white">Kiến thức cần ghi nhớ: </strong>
                    {currentChecked.keyTakeaway}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Navigation Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Câu trước</span>
            </button>

            <div className="flex items-center gap-3">
              {currentIndex < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  <span>Câu tiếp theo</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setFinished(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Xem tổng kết ôn tập</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
