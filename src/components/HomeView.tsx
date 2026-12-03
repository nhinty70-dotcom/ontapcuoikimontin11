import { useState } from 'react';
import { ArrowRight, BookOpen, ClipboardCheck, History, Layers } from 'lucide-react';
import type { ExamConfig } from '../types.ts';

export interface OverviewData {
  totalQuestions: number;
  validQuestions: number;
  sampleQuestions: number;
  needsReviewCount: number;
  totalExamAttempts: number;
  topics: Array<{ name: string; count: number }>;
  examConfig: ExamConfig;
  storageMode: 'supabase' | 'local';
}

interface HomeViewProps {
  overview: OverviewData | null;
  loading: boolean;
  onStartPractice: (topic?: string) => void;
  onStartExam: () => void;
  onOpenHistory: () => void;
}

export function HomeView({
  overview,
  loading,
  onStartPractice,
  onStartExam,
  onOpenHistory,
}: HomeViewProps) {
  const [heroImgError, setHeroImgError] = useState(false);
  const [conceptImgError, setConceptImgError] = useState(false);

  const validCount = overview?.validQuestions ?? 0;
  const duration = overview?.examConfig.examDurationMinutes ?? 15;
  const topicCount = overview?.topics.length ?? 0;
  const attempts = overview?.totalExamAttempts ?? 0;

  return (
    <div className="space-y-16 pb-12">
      {/* Hero Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch pt-4">
        <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
          <p className="text-sm font-medium text-blue-600 dark:text-blue-400">
            Hệ thống ôn luyện trực tuyến · Môn Tin học lớp 11
          </p>

          <h1
            className="text-3xl sm:text-4xl lg:text-[3.1rem] font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            ÔN TẬP CUỐI HỌC KÌ – TIN HỌC 11
          </h1>

          <p className="text-lg sm:text-xl font-medium text-violet-700 dark:text-violet-300 max-w-2xl">
            Vững kiến thức – Tự tin làm bài – Chinh phục điểm 10
          </p>

          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
            Nền tảng luyện tập trắc nghiệm thông minh với giải thích tức thì theo từng chuyên đề, đề kiểm tra thử 14 câu chấm điểm chuẩn thang 10 và biểu đồ theo dõi tiến bộ qua từng lần thi.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="button"
              onClick={onStartExam}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white font-semibold text-sm sm:text-base transition-all duration-150 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              <ClipboardCheck className="w-5 h-5" />
              <span>Kiểm tra thử 14 câu</span>
            </button>

            <button
              type="button"
              onClick={() => onStartPractice('Tất cả')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold text-sm sm:text-base transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-5 h-5 text-violet-600 dark:text-violet-400" />
              <span>Ôn tập kiến thức</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 flex">
          <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900 min-h-[260px]">
            {!heroImgError ? (
              <img
                src="/src/assets/images/hero_informatics_workspace_1796264218821.jpg"
                alt="Không gian học tập công nghệ và thuật toán Tin học 11"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-blue-50 to-violet-50 dark:from-slate-900 dark:to-indigo-950 text-center">
                <Layers className="w-12 h-12 text-blue-600 dark:text-blue-400 mb-3" />
                <p className="font-display font-semibold text-slate-800 dark:text-slate-200">
                  Ngân hàng trắc nghiệm Tin học 11
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4-column KPI strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Câu hỏi sẵn sàng</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {loading ? '—' : validCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Đã kiểm duyệt đáp án chuẩn
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Cấu trúc đề thi thử</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            14 câu
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Thời gian làm bài: {duration} phút
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Chuyên đề ôn tập</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-violet-600 dark:text-violet-400">
            {loading ? '—' : topicCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Python, SQL, CSDL, Đồ họa, An toàn số
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Lượt thi đã chấm</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {loading ? '—' : attempts}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Chấm điểm máy chủ bảo mật
          </p>
        </div>
      </section>

      {/* Topics & Study Workflow */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                Ôn tập theo chuyên đề trọng tâm
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Chọn một chủ đề bất kỳ để luyện tập và xem lời giải thích ngay sau mỗi câu.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenHistory}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              <History className="w-4 h-4" />
              <span>Xem lịch sử học tập</span>
            </button>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {loading && (
              <div className="py-8 text-sm text-slate-500 dark:text-slate-400">
                Đang tải danh sách chuyên đề...
              </div>
            )}

            {!loading && overview?.topics.length === 0 && (
              <div className="py-8 text-sm text-slate-500 dark:text-slate-400">
                Chưa có chuyên đề nào. Giáo viên vui lòng thêm câu hỏi trong mục Quản trị.
              </div>
            )}

            {overview?.topics.map((topic, idx) => (
              <button
                key={topic.name}
                type="button"
                onClick={() => onStartPractice(topic.name)}
                className="w-full py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 px-2 -mx-2 rounded-xl transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <span className="font-mono text-sm font-semibold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {topic.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {topic.count} câu hỏi trắc nghiệm
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 group-hover:translate-x-0.5 transition-all shrink-0" />
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="aspect-[4/3] w-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            {!conceptImgError ? (
              <img
                src="/src/assets/images/concept_database_ai_1796264219296.jpg"
                alt="Minh họa cấu trúc cơ sở dữ liệu và luồng tri thức Tin học 11"
                referrerPolicy="no-referrer"
                onError={() => setConceptImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-600/10 to-violet-600/10">
                <BookOpen className="w-10 h-10 text-violet-600 dark:text-violet-400" />
              </div>
            )}
          </div>
          <div className="p-6 sm:p-8 space-y-5">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Lộ trình 3 bước chinh phục điểm 10
            </h3>
            <ol className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex gap-3">
                <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 shrink-0">01.</span>
                <span>Ôn tập từng chuyên đề để nắm chắc kiến thức nền tảng và đọc giải thích chi tiết.</span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono font-semibold text-violet-600 dark:text-violet-400 shrink-0">02.</span>
                <span>Làm bài kiểm tra thử 14 câu có đồng hồ đếm ngược, tự động lưu tiến độ khi tải lại trang.</span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 shrink-0">03.</span>
                <span>Xem lại các câu sai, ghi nhớ trọng tâm và luyện lại riêng những câu chưa vững.</span>
              </li>
            </ol>
          </div>
        </div>
      </section>
    </div>
  );
}
