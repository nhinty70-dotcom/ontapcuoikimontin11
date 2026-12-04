import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Search, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ExamResult } from '../types.ts';
import { getPracticeHistory, getStoredExamHistory } from '../utils/storage.ts';

interface HistoryViewProps {
  onViewResult: (result: ExamResult) => void;
  onStartExam: () => void;
}

export function HistoryView({ onViewResult, onStartExam }: HistoryViewProps) {
  const [results, setResults] = useState<ExamResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [nameQuery, setNameQuery] = useState('');
  const [classQuery, setClassQuery] = useState('');

  const practiceHistory = useMemo(() => getPracticeHistory(), []);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (nameQuery.trim()) params.set('studentName', nameQuery.trim());
      if (classQuery.trim()) params.set('studentClass', classQuery.trim());

      let serverList: ExamResult[] = [];
      try {
        const res = await fetch(`/api/history?${params.toString()}`);
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as { results?: ExamResult[] };
          serverList = data.results ?? [];
        }
      } catch {
        // Fallback to localStorage history below
      }

      const localList = getStoredExamHistory().filter((r) => {
        const matchName =
          !nameQuery.trim() ||
          r.studentName.toLowerCase().includes(nameQuery.trim().toLowerCase());
        const matchClass =
          !classQuery.trim() ||
          r.studentClass.toLowerCase().includes(classQuery.trim().toLowerCase());
        return matchName && matchClass;
      });

      const mergedMap = new Map<string, ExamResult>();
      for (const item of [...serverList, ...localList]) {
        if (!mergedMap.has(item.id)) {
          mergedMap.set(item.id, item);
        }
      }
      const merged = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
      );
      setResults(merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tải lịch sử.');
    } finally {
      setLoading(false);
    }
  }, [nameQuery, classQuery]);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  const stats = useMemo(() => {
    const count = results.length;
    if (count === 0) {
      return { count: 0, maxScore: 0, avgScore: 0 };
    }
    const maxScore = Math.max(...results.map((r) => r.score));
    const avgScore =
      Math.round((results.reduce((sum, r) => sum + r.score, 0) / count) * 100) / 100;
    return { count, maxScore, avgScore };
  }, [results]);

  const progressChartData = useMemo(() => {
    return [...results]
      .reverse()
      .map((r, idx) => ({
        attempt: `Lần ${idx + 1}`,
        score: r.score,
        date: new Date(r.submittedAt).toLocaleDateString('vi-VN'),
        student: r.studentName,
      }));
  }, [results]);

  const weakTopicsData = useMemo(() => {
    const map = new Map<string, { topic: string; wrong: number; total: number }>();
    for (const r of results) {
      for (const d of r.details) {
        const cur = map.get(d.topic) ?? { topic: d.topic, wrong: 0, total: 0 };
        cur.total += 1;
        if (!d.isCorrect) cur.wrong += 1;
        map.set(d.topic, cur);
      }
    }
    for (const p of practiceHistory) {
      const cur = map.get(p.topic) ?? { topic: p.topic, wrong: 0, total: 0 };
      cur.total += 1;
      if (!p.isCorrect) cur.wrong += 1;
      map.set(p.topic, cur);
    }
    return Array.from(map.values())
      .filter((x) => x.wrong > 0)
      .map((x) => ({
        topic: x.topic.length > 22 ? `${x.topic.slice(0, 20)}...` : x.topic,
        fullTopic: x.topic,
        wrongCount: x.wrong,
        wrongRate: Math.round((x.wrong / x.total) * 100),
      }))
      .sort((a, b) => b.wrongCount - a.wrongCount);
  }, [results, practiceHistory]);

  const practiceStats = useMemo(() => {
    const total = practiceHistory.length;
    const correct = practiceHistory.filter((p) => p.isCorrect).length;
    return {
      total,
      correct,
      accuracy: total > 0 ? Math.round((correct / total) * 100) : 0,
    };
  }, [practiceHistory]);

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Lịch sử học tập và tiến bộ
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Theo dõi điểm số các lần kiểm tra thử, hoạt động ôn tập và những chuyên đề cần củng cố.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={nameQuery}
              onChange={(e) => setNameQuery(e.target.value)}
              placeholder="Lọc theo họ tên..."
              className="pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <input
            type="text"
            value={classQuery}
            onChange={(e) => setClassQuery(e.target.value)}
            placeholder="Lọc theo lớp (vd: 11A1)"
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 w-44"
          />
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Số lần kiểm tra</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {stats.count}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Điểm cao nhất</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.maxScore.toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Điểm trung bình</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {stats.avgScore.toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Câu ôn tập trên máy</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-violet-600 dark:text-violet-400">
            {practiceStats.total}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Đúng {practiceStats.accuracy}%
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <span>Biểu đồ tiến bộ qua các lần kiểm tra</span>
          </h2>
          {progressChartData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-sm text-slate-500 dark:text-slate-400 gap-3">
              <p>Chưa có dữ liệu bài kiểm tra nào.</p>
              <button
                type="button"
                onClick={onStartExam}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Làm bài kiểm tra thử ngay
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={progressChartData} margin={{ top: 10, right: 16, left: -12, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="attempt" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 12 }} />
                  <Tooltip
                    formatter={(val) => [`${val} điểm`, 'Điểm số']}
                    contentStyle={{ borderRadius: '12px', fontSize: '13px' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="#2563EB"
                    strokeWidth={3}
                    dot={{ r: 4, fill: '#7C3AED' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Chủ đề thường trả lời sai
          </h2>
          {weakTopicsData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
              Chưa ghi nhận câu trả lời sai theo chủ đề.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weakTopicsData} margin={{ top: 10, right: 16, left: -12, bottom: 25 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="topic" tick={{ fontSize: 11 }} interval={0} angle={12} textAnchor="end" height={52} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip
                    formatter={(val) => [`${val} câu sai`, 'Số câu sai']}
                    contentStyle={{ borderRadius: '12px', fontSize: '13px' }}
                  />
                  <Bar dataKey="wrongCount" fill="#7C3AED" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Exam Attempts Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-6 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Danh sách các lần kiểm tra đã lưu
          </h2>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Đang tải lịch sử bài thi...
          </div>
        ) : results.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Chưa có bài kiểm tra nào khớp với bộ lọc hiện tại.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3.5 px-5">Ngày giờ làm bài</th>
                  <th className="py-3.5 px-5">Họ và tên</th>
                  <th className="py-3.5 px-5">Lớp</th>
                  <th className="py-3.5 px-5">Điểm số</th>
                  <th className="py-3.5 px-5">Đúng / Tổng</th>
                  <th className="py-3.5 px-5">Đánh giá</th>
                  <th className="py-3.5 px-5 text-right">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {results.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3.5 px-5 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {new Date(r.submittedAt).toLocaleString('vi-VN')}
                    </td>
                    <td className="py-3.5 px-5 font-medium text-slate-900 dark:text-white">
                      {r.studentName}
                    </td>
                    <td className="py-3.5 px-5 text-slate-600 dark:text-slate-300">
                      {r.studentClass}
                    </td>
                    <td className="py-3.5 px-5 font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                      {r.score.toFixed(2)}
                    </td>
                    <td className="py-3.5 px-5 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {r.correctCount}/{r.totalQuestions}
                    </td>
                    <td className="py-3.5 px-5 text-slate-700 dark:text-slate-200">
                      {r.encouragement}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => onViewResult(r)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Xem lại</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
