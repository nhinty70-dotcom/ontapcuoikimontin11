import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Home,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ExamResult, OptionKey } from '../types.ts';
import { SafeQuestionBody } from './SafeQuestionBody.tsx';

interface ExamResultViewProps {
  result: ExamResult;
  onPracticeWrong: (wrongIds: string[]) => void;
  onRetakeExam: () => void;
  onGoHome: () => void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins} phút ${secs} giây`;
}

export function ExamResultView({
  result,
  onPracticeWrong,
  onRetakeExam,
  onGoHome,
}: ExamResultViewProps) {
  const [showAllQuestions, setShowAllQuestions] = useState(false);

  const wrongOrUnanswered = useMemo(
    () => result.details.filter((d) => !d.isCorrect),
    [result.details]
  );

  const wrongIds = useMemo(
    () => wrongOrUnanswered.map((d) => d.questionId),
    [wrongOrUnanswered]
  );

  const displayedList = showAllQuestions ? result.details : wrongOrUnanswered;

  const pieData = [
    { name: 'Trả lời đúng', value: result.correctCount, color: '#059669' },
    { name: 'Trả lời sai', value: result.wrongCount, color: '#E11D48' },
    { name: 'Chưa trả lời', value: result.unansweredCount, color: '#94A3B8' },
  ].filter((d) => d.value > 0);

  const topicBreakdown = useMemo(() => {
    const map = new Map<string, { topic: string; correct: number; total: number }>();
    for (const d of result.details) {
      const cur = map.get(d.topic) ?? { topic: d.topic, correct: 0, total: 0 };
      cur.total += 1;
      if (d.isCorrect) cur.correct += 1;
      map.set(d.topic, cur);
    }
    return Array.from(map.values()).map((item) => ({
      topic: item.topic.length > 22 ? `${item.topic.slice(0, 20)}...` : item.topic,
      accuracy: Math.round((item.correct / item.total) * 100),
      correct: item.correct,
      total: item.total,
    }));
  }, [result.details]);

  const scoreToneClass =
    result.score >= 8
      ? 'text-emerald-600 dark:text-emerald-400'
      : result.score >= 5
        ? 'text-blue-600 dark:text-blue-400'
        : 'text-rose-600 dark:text-rose-400';

  return (
    <div className="space-y-8 pb-12">
      {/* Header Summary Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-white">
                {result.studentName}
              </span>
              <span aria-hidden="true">·</span>
              <span>Lớp {result.studentClass}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {new Date(result.submittedAt).toLocaleString('vi-VN')}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <Sparkles className="w-6 h-6 text-violet-600 dark:text-violet-400 shrink-0" />
              <span>{result.encouragement}</span>
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Thời gian hoàn thành: <strong className="tabular-nums">{formatDuration(result.timeSpentSeconds)}</strong> · Tỉ lệ chính xác:{' '}
              <strong className="tabular-nums">{result.accuracyPercent}%</strong>
            </p>
          </div>

          <div className="text-left md:text-right shrink-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Điểm số (thang 10)
            </p>
            <p className={`text-4xl sm:text-5xl font-bold font-mono tabular-nums mt-1 ${scoreToneClass}`}>
              {result.score.toFixed(2)}
              <span className="text-lg font-normal text-slate-400"> / 10</span>
            </p>
          </div>
        </div>

        {/* 4 Key Counts */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
            <p className="text-xs text-slate-500 dark:text-slate-400">Tổng số câu hỏi</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {result.totalQuestions}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30">
            <p className="text-xs text-emerald-700 dark:text-emerald-300">Số câu đúng</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {result.correctCount}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-rose-50/70 dark:bg-rose-950/30">
            <p className="text-xs text-rose-700 dark:text-rose-300">Số câu sai</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              {result.wrongCount}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-800/80">
            <p className="text-xs text-slate-600 dark:text-slate-400">Chưa trả lời</p>
            <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-700 dark:text-slate-200">
              {result.unansweredCount}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => setShowAllQuestions((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>
              {showAllQuestions
                ? `Chỉ xem câu sai / chưa làm (${wrongOrUnanswered.length})`
                : `Xem lại toàn bộ bài làm (${result.totalQuestions})`}
            </span>
          </button>

          {wrongIds.length > 0 && (
            <button
              type="button"
              onClick={() => onPracticeWrong(wrongIds)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Ôn tập các câu sai ({wrongIds.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRetakeExam}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Làm đề kiểm tra mới</span>
          </button>

          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Home className="w-4 h-4" />
            <span>Quay về trang chủ</span>
          </button>
        </div>
      </section>

      {/* Recharts Visual Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Phân bố kết quả bài làm
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={88}
                  paddingAngle={3}
                >
                  {pieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => [`${value} câu`, 'Số lượng']}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #cbd5e1',
                    fontSize: '13px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap justify-center gap-5 text-xs text-slate-600 dark:text-slate-300">
            {pieData.map((item) => (
              <span key={item.name} className="inline-flex items-center gap-2 tabular-nums">
                <span
                  className="w-3 h-3 rounded-sm inline-block"
                  style={{ backgroundColor: item.color }}
                />
                {item.name}: <strong>{item.value}</strong>
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Tỉ lệ đúng theo từng chủ đề (%)
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topicBreakdown} margin={{ top: 10, right: 12, left: -12, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="topic" tick={{ fontSize: 11 }} interval={0} angle={-12} textAnchor="end" height={50} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip
                  formatter={(val) => [`${val}%`, 'Chính xác']}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #cbd5e1',
                    fontSize: '13px',
                  }}
                />
                <Bar dataKey="accuracy" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Detailed Review List */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {showAllQuestions
              ? 'Chi tiết toàn bộ 14 câu hỏi'
              : wrongOrUnanswered.length > 0
                ? `Các câu trả lời sai hoặc chưa trả lời (${wrongOrUnanswered.length})`
                : 'Chúc mừng! Bạn trả lời đúng toàn bộ 14/14 câu hỏi'}
          </h2>
        </div>

        {displayedList.map((item) => (
          <div
            key={item.questionId}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-sm font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                Câu {item.order}
              </span>
              {item.isCorrect ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Trả lời đúng</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  <XCircle className="w-4 h-4" />
                  <span>{item.selectedOption ? 'Trả lời sai' : 'Chưa trả lời'}</span>
                </span>
              )}
            </div>

            <SafeQuestionBody
              content={item.content}
              codeSnippet={item.codeSnippet}
              imageUrl={item.imageUrl}
              topic={item.topic}
              difficulty={item.difficulty}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
              {(['A', 'B', 'C', 'D'] as OptionKey[]).map((letter) => {
                const isCorrect = item.correctOption === letter;
                const isSelected = item.selectedOption === letter;
                let cls =
                  'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-slate-700 dark:text-slate-300';
                if (isCorrect) {
                  cls =
                    'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100 font-medium';
                } else if (isSelected && !item.isCorrect) {
                  cls =
                    'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-950 dark:text-rose-100';
                }
                return (
                  <div key={letter} className={`p-3 rounded-xl border flex items-start gap-2.5 ${cls}`}>
                    <span className="font-mono font-bold shrink-0">{letter}.</span>
                    <span className="break-words">{item.options[letter]}</span>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-4 space-y-2 text-sm">
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-slate-700 dark:text-slate-200">
                <span>
                  Bạn chọn:{' '}
                  <strong className={item.isCorrect ? 'text-emerald-600' : 'text-rose-600'}>
                    {item.selectedOption ?? 'Chưa chọn'}
                  </strong>
                </span>
                <span>
                  Đáp án đúng:{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {item.correctOption}
                  </strong>
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                <strong className="text-slate-900 dark:text-white">Giải thích: </strong>
                {item.explanation}
              </p>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                <strong className="text-slate-900 dark:text-white">Kiến thức cần ghi nhớ: </strong>
                {item.keyTakeaway}
              </p>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
