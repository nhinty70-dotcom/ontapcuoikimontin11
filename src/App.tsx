import { useCallback, useEffect, useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ExamResultView } from './components/ExamResultView.tsx';
import { ExamView } from './components/ExamView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { HomeView, type OverviewData } from './components/HomeView.tsx';
import { PracticeView } from './components/PracticeView.tsx';
import { TeacherPortalView } from './components/TeacherPortalView.tsx';
import type { ExamResult } from './types.ts';
import { getBuiltinOverview } from './utils/builtinFallback.ts';
import { getStoredTheme, setStoredTheme } from './utils/storage.ts';

type ActiveRoute = 'home' | 'practice' | 'exam' | 'result' | 'history' | 'teacher';

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getStoredTheme());

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);

  // Practice navigation context
  const [practiceTopic, setPracticeTopic] = useState<string>('Tất cả');
  const [practiceMode, setPracticeMode] = useState<'all' | 'topic' | 'random' | 'wrong'>('all');
  const [practiceWrongIds, setPracticeWrongIds] = useState<string[] | undefined>(undefined);

  // Exam & Result context
  const [latestResult, setLatestResult] = useState<ExamResult | null>(null);
  const [examResetKey, setExamResetKey] = useState(0);

  // Teacher auth token kept strictly in React memory (never persisted in localStorage)
  const [teacherToken, setTeacherToken] = useState<string | null>(null);
  const [teacherName, setTeacherName] = useState<string>('Giáo viên Tin học 11');

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    setStoredTheme(theme);
  }, [theme]);

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/overview');
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        setOverview((prev) => prev ?? getBuiltinOverview());
        return;
      }
      const data = (await res.json()) as OverviewData;
      if (data && typeof data.validQuestions === 'number') {
        setOverview(data);
      } else {
        setOverview((prev) => prev ?? getBuiltinOverview());
      }
    } catch {
      setOverview((prev) => prev ?? getBuiltinOverview());
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const navigate = (next: ActiveRoute) => {
    setRoute(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartPractice = (topic?: string) => {
    if (topic && topic !== 'Tất cả') {
      setPracticeMode('topic');
      setPracticeTopic(topic);
    } else {
      setPracticeMode('all');
      setPracticeTopic('Tất cả');
    }
    setPracticeWrongIds(undefined);
    navigate('practice');
  };

  const handlePracticeWrongFromResult = (wrongIds: string[]) => {
    setPracticeMode('wrong');
    setPracticeWrongIds(wrongIds);
    navigate('practice');
  };

  const handleExamSubmitted = (result: ExamResult) => {
    setLatestResult(result);
    void fetchOverview();
    navigate('result');
  };

  const handleRetakeExam = () => {
    setExamResetKey((k) => k + 1);
    navigate('exam');
  };

  const topicNames = overview?.topics.map((t) => t.name) ?? [];

  const navItems: Array<{ id: ActiveRoute; label: string }> = [
    { id: 'home', label: 'Trang chủ' },
    { id: 'practice', label: 'Ôn tập' },
    { id: 'exam', label: 'Kiểm tra' },
    { id: 'history', label: 'Lịch sử' },
    { id: 'teacher', label: 'Giáo viên' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100 transition-colors duration-150">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Title */}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Tin học 11
          </button>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => {
              const active =
                route === item.id || (route === 'result' && item.id === 'exam');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'practice') {
                      handleStartPractice('Tất cả');
                    } else {
                      navigate(item.id);
                    }
                  }}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary CTA on desktop + mobile menu trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('exam')}
              className="hidden md:inline-flex items-center justify-center px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Thi thử ngay
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Mở menu điều hướng"
              className="md:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'practice') {
                    handleStartPractice('Tất cả');
                  } else {
                    navigate(item.id);
                  }
                }}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium cursor-pointer ${
                  route === item.id
                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Workspace Utility Strip (Light/Dark theme toggle & context line below header) */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 flex items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span className="truncate">
          TIN HỌC 11 – CHINH PHỤC CUỐI KÌ · Vững kiến thức – Tự tin làm bài – Chinh phục điểm 10
        </span>

        <button
          type="button"
          onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {theme === 'light' ? (
            <>
              <Moon className="w-3.5 h-3.5 text-violet-600" />
              <span>Chế độ tối</span>
            </>
          ) : (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span>Chế độ sáng</span>
            </>
          )}
        </button>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={route === 'exam' ? `exam-${examResetKey}` : route}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {route === 'home' && (
              <HomeView
                overview={overview}
                loading={overviewLoading}
                onStartPractice={handleStartPractice}
                onStartExam={() => navigate('exam')}
                onOpenHistory={() => navigate('history')}
              />
            )}

            {route === 'practice' && (
              <PracticeView
                topics={topicNames}
                initialTopic={practiceTopic}
                initialMode={practiceMode}
                initialWrongIds={practiceWrongIds}
                onGoHome={() => navigate('home')}
              />
            )}

            {route === 'exam' && (
              <ExamView
                validQuestionCount={overview?.validQuestions ?? 24}
                defaultDurationMinutes={overview?.examConfig.examDurationMinutes ?? 15}
                onExamSubmitted={handleExamSubmitted}
                onCancel={() => navigate('home')}
              />
            )}

            {route === 'result' && latestResult && (
              <ExamResultView
                result={latestResult}
                onPracticeWrong={handlePracticeWrongFromResult}
                onRetakeExam={handleRetakeExam}
                onGoHome={() => navigate('home')}
              />
            )}

            {route === 'history' && (
              <HistoryView
                onViewResult={(res) => {
                  setLatestResult(res);
                  navigate('result');
                }}
                onStartExam={() => navigate('exam')}
              />
            )}

            {route === 'teacher' && (
              <TeacherPortalView
                teacherToken={teacherToken}
                teacherName={teacherName}
                onAuthenticated={(token, name) => {
                  setTeacherToken(token);
                  setTeacherName(name);
                }}
                onLogout={() => setTeacherToken(null)}
                onBankUpdated={() => void fetchOverview()}
                onViewStudentResult={(res) => {
                  setLatestResult(res);
                  navigate('result');
                }}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <p>© {new Date().getFullYear()} TIN HỌC 11 – CHINH PHỤC CUỐI KÌ. Hệ thống ôn tập và kiểm tra trực tuyến.</p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => handleStartPractice('Tất cả')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Ôn tập
            </button>
            <button
              type="button"
              onClick={() => navigate('exam')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Kiểm tra 14 câu
            </button>
            <button
              type="button"
              onClick={() => navigate('teacher')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Cổng giáo viên
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
