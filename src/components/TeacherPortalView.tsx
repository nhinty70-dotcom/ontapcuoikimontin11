import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  Lock,
  LogOut,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DifficultyLevel,
  ExamConfig,
  ExamResult,
  OptionKey,
  ParsedImportResponse,
  Question,
} from '../types.ts';

interface TeacherAuthStatus {
  needsSetup: boolean;
  envPasscodeConfigured: boolean;
  envEmailConfigured?: boolean;
  teacherName?: string;
  teacherEmail?: string;
}

interface HardestQuestionStat {
  id: string;
  content: string;
  topic: string;
  difficulty: string;
  attemptCount: number;
  wrongCount: number;
  wrongRate: number;
}

interface TeacherPortalViewProps {
  teacherToken: string | null;
  teacherName: string;
  onAuthenticated: (token: string, name: string) => void;
  onLogout: () => void;
  onBankUpdated: () => void;
  onViewStudentResult: (result: ExamResult) => void;
}

type TeacherTab = 'bank' | 'settings' | 'results';

const EMPTY_FORM: Omit<Question, 'id' | 'createdAt'> = {
  content: '',
  options: { A: '', B: '', C: '', D: '' },
  correctAnswer: 'A',
  explanation: '',
  keyTakeaway: '',
  topic: 'Cơ sở dữ liệu quan hệ',
  difficulty: 'Nhận biết',
  codeSnippet: '',
  imageUrl: '',
};

export function TeacherPortalView({
  teacherToken,
  teacherName,
  onAuthenticated,
  onLogout,
  onBankUpdated,
  onViewStudentResult,
}: TeacherPortalViewProps) {
  // Auth state
  const [authStatus, setAuthStatus] = useState<TeacherAuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginEmail, setLoginEmail] = useState('nhinty70@fpt.edu.vn');
  const [loginName, setLoginName] = useState('Giáo viên Tin học 11');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Dashboard tabs
  const [activeTab, setActiveTab] = useState<TeacherTab>('bank');

  // Question bank state
  const [questions, setQuestions] = useState<Question[]>([]);
  const [bankLoading, setBankLoading] = useState(false);
  const [bankFilterTopic, setBankFilterTopic] = useState('Tất cả');
  const [bankFilterFlag, setBankFilterFlag] = useState<'all' | 'review' | 'sample'>('all');
  const [bankSearch, setBankSearch] = useState('');

  // Upload & Staging state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [stagedImport, setStagedImport] = useState<ParsedImportResponse | null>(null);
  const [publishMode, setPublishMode] = useState<'append' | 'replace'>('append');
  const [publishing, setPublishing] = useState(false);
  const [aiBusyId, setAiBusyId] = useState<string | null>(null);

  // Add/Edit Question Modal
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [formState, setFormState] = useState<Omit<Question, 'id' | 'createdAt'>>(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);

  // Settings state
  const [examConfig, setExamConfig] = useState<ExamConfig>({
    examDurationMinutes: 15,
    shuffleQuestions: true,
    shuffleOptions: true,
  });
  const [savingConfig, setSavingConfig] = useState(false);

  // Student results & hardest analytics
  const [studentResults, setStudentResults] = useState<ExamResult[]>([]);
  const [hardestQuestions, setHardestQuestions] = useState<HardestQuestionStat[]>([]);
  const [resultSearch, setResultSearch] = useState('');

  // Status feedback banner
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const authHeaders = useMemo<Record<string, string>>(() => {
    const h: Record<string, string> = {};
    if (teacherToken) h.Authorization = `Bearer ${teacherToken}`;
    return h;
  }, [teacherToken]);

  // Check teacher auth status when not logged in
  useEffect(() => {
    if (teacherToken) {
      setAuthLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/status');
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          throw new Error('Không thể kết nối dịch vụ xác thực.');
        }
        const data = (await res.json()) as TeacherAuthStatus;
        if (!cancelled) {
          setAuthStatus(data);
          if (data.teacherEmail) {
            setLoginEmail(data.teacherEmail);
          }
          if (data.teacherName) {
            setLoginName(data.teacherName);
          }
        }
      } catch {
        if (!cancelled) setAuthError('Không thể kiểm tra trạng thái đăng nhập.');
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [teacherToken]);

  const loadTeacherData = useCallback(async () => {
    if (!teacherToken) return;
    setBankLoading(true);
    setErrorMessage('');
    try {
      const [qRes, sRes, rRes] = await Promise.all([
        fetch('/api/teacher/questions', { headers: { Authorization: `Bearer ${teacherToken}` } }),
        fetch('/api/teacher/settings', { headers: { Authorization: `Bearer ${teacherToken}` } }),
        fetch('/api/teacher/results', { headers: { Authorization: `Bearer ${teacherToken}` } }),
      ]);

      if (qRes.status === 401 || sRes.status === 401 || rRes.status === 401) {
        onLogout();
        return;
      }

      const [qData, sData, rData] = await Promise.all([
        qRes.json() as Promise<{ questions?: Question[] }>,
        sRes.json() as Promise<ExamConfig>,
        rRes.json() as Promise<{ results?: ExamResult[]; hardestQuestions?: HardestQuestionStat[] }>,
      ]);

      setQuestions(qData.questions ?? []);
      setExamConfig(sData);
      setStudentResults(rData.results ?? []);
      setHardestQuestions(rData.hardestQuestions ?? []);
    } catch {
      setErrorMessage('Không thể tải dữ liệu quản trị giáo viên.');
    } finally {
      setBankLoading(false);
    }
  }, [teacherToken, onLogout]);

  useEffect(() => {
    if (teacherToken) {
      void loadTeacherData();
    }
  }, [teacherToken, loadTeacherData]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    setAuthError('');
    try {
      const endpoint = authStatus?.needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const payload = authStatus?.needsSetup
        ? { name: loginName, email: loginEmail, password: loginPassword }
        : { email: loginEmail, password: loginPassword };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const rawText = await res.text();
      let data: { token?: string; name?: string; error?: string } | null = null;
      try {
        data = JSON.parse(rawText) as { token?: string; name?: string; error?: string };
      } catch {
        data = null;
      }
      if (!res.ok || !data?.token) {
        throw new Error(data?.error || 'Xác thực không thành công.');
      }
      setLoginPassword('');
      onAuthenticated(data.token, data.name || 'Giáo viên Tin học 11');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Lỗi xác thực.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    if (!teacherToken) return;
    setUploading(true);
    setUploadError('');
    setStatusMessage('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/teacher/upload', {
        method: 'POST',
        headers: { ...authHeaders },
        body: formData,
      });
      const rawText = await res.text();
      let data: (ParsedImportResponse & { error?: string }) | null = null;
      try {
        data = JSON.parse(rawText) as ParsedImportResponse & { error?: string };
      } catch {
        data = null;
      }
      if (res.status === 401) {
        onLogout();
        throw new Error('Phiên đăng nhập giáo viên đã hết hạn. Vui lòng đăng nhập lại.');
      }
      if (!res.ok || !data) {
        throw new Error(data?.error || 'Không thể phân tích tệp câu hỏi. Vui lòng kiểm tra định dạng tệp.');
      }
      setStagedImport(data);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Lỗi tải tệp.');
    } finally {
      setUploading(false);
    }
  };

  const handleAiSuggestForStaged = async (q: Question) => {
    if (!teacherToken) return;
    setAiBusyId(q.id);
    setErrorMessage('');
    try {
      const res = await fetch('/api/teacher/ai-suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          content: q.content,
          options: q.options,
          correctAnswer: q.correctAnswer,
          topic: q.topic,
          codeSnippet: q.codeSnippet,
        }),
      });
      const data = (await res.json()) as {
        explanation?: string;
        keyTakeaway?: string;
        suggestedTopic?: string;
        suggestedDifficulty?: DifficultyLevel;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể đề xuất giải thích từ AI.');
      }
      setStagedImport((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          questions: prev.questions.map((item) =>
            item.id === q.id
              ? {
                  ...item,
                  explanation: data.explanation || item.explanation,
                  keyTakeaway: data.keyTakeaway || item.keyTakeaway,
                  topic:
                    item.topic === 'Kiến thức chung' && data.suggestedTopic
                      ? data.suggestedTopic
                      : item.topic,
                  difficulty: data.suggestedDifficulty || item.difficulty,
                }
              : item
          ),
        };
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Lỗi AI đề xuất.');
    } finally {
      setAiBusyId(null);
    }
  };

  const handlePublishStaged = async () => {
    if (!teacherToken || !stagedImport) return;
    setPublishing(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      const res = await fetch('/api/teacher/questions/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          mode: publishMode,
          questions: stagedImport.questions,
        }),
      });
      const data = (await res.json()) as {
        savedCount?: number;
        totalCount?: number;
        questions?: Question[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể xuất bản câu hỏi.');
      }
      setQuestions(data.questions ?? []);
      setStagedImport(null);
      setStatusMessage(
        `Đã lưu và xuất bản ${data.savedCount ?? 0} câu hỏi. Tổng ngân hàng hiện có ${data.totalCount ?? 0} câu.`
      );
      onBankUpdated();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Lỗi xuất bản.');
    } finally {
      setPublishing(false);
    }
  };

  const handleAiSuggestForModal = async () => {
    if (!teacherToken) return;
    setAiBusyId('modal');
    setErrorMessage('');
    try {
      const res = await fetch('/api/teacher/ai-suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          content: formState.content,
          options: formState.options,
          correctAnswer: formState.correctAnswer,
          topic: formState.topic,
          codeSnippet: formState.codeSnippet,
        }),
      });
      const data = (await res.json()) as {
        explanation?: string;
        keyTakeaway?: string;
        suggestedTopic?: string;
        suggestedDifficulty?: DifficultyLevel;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Không thể tạo giải thích AI.');
      }
      setFormState((prev) => ({
        ...prev,
        explanation: data.explanation || prev.explanation,
        keyTakeaway: data.keyTakeaway || prev.keyTakeaway,
        topic: prev.topic || data.suggestedTopic || 'Kiến thức chung',
        difficulty: data.suggestedDifficulty || prev.difficulty,
      }));
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Lỗi AI đề xuất.');
    } finally {
      setAiBusyId(null);
    }
  };

  const handleSaveQuestionForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherToken) return;
    setSavingForm(true);
    setErrorMessage('');
    try {
      const url = editingQuestion
        ? `/api/teacher/questions/${encodeURIComponent(editingQuestion.id)}`
        : '/api/teacher/questions';
      const method = editingQuestion ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          ...formState,
          isSample: false,
        }),
      });
      const data = (await res.json()) as { question?: Question; error?: string };
      if (!res.ok || !data.question) {
        throw new Error(data.error || 'Không thể lưu câu hỏi.');
      }
      await loadTeacherData();
      onBankUpdated();
      setEditingQuestion(null);
      setIsCreating(false);
      setStatusMessage('Đã cập nhật câu hỏi vào ngân hàng.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Lỗi lưu câu hỏi.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    if (!teacherToken) return;
    try {
      const res = await fetch(`/api/teacher/questions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { ...authHeaders },
      });
      if (!res.ok) throw new Error('Không thể xóa câu hỏi.');
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      onBankUpdated();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Lỗi xóa câu hỏi.');
    }
  };

  const handleDeleteSampleQuestions = async () => {
    if (!teacherToken) return;
    try {
      const res = await fetch('/api/teacher/questions-sample', {
        method: 'DELETE',
        headers: { ...authHeaders },
      });
      const data = (await res.json()) as { removedCount?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Không thể xóa câu hỏi mẫu.');
      await loadTeacherData();
      onBankUpdated();
      setStatusMessage(`Đã xóa ${data.removedCount ?? 0} câu hỏi dữ liệu mẫu.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Lỗi xóa câu hỏi mẫu.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherToken) return;
    setSavingConfig(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      const res = await fetch('/api/teacher/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(examConfig),
      });
      const data = (await res.json()) as ExamConfig & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Không thể lưu cấu hình.');
      setExamConfig(data);
      onBankUpdated();
      setStatusMessage('Đã lưu cấu hình đề kiểm tra thành công.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Lỗi lưu cấu hình.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleExportExcel = async () => {
    if (!teacherToken) return;
    try {
      const params = new URLSearchParams();
      if (resultSearch.trim()) params.set('q', resultSearch.trim());
      const res = await fetch(`/api/teacher/results/export?${params.toString()}`, {
        headers: { ...authHeaders },
      });
      if (!res.ok) throw new Error('Không thể xuất bảng điểm.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'bang_diem_tin_hoc_11.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Lỗi xuất Excel.');
    }
  };

  const topics = useMemo(() => {
    const set = new Set<string>(questions.map((q) => q.topic));
    return ['Tất cả', ...Array.from(set)];
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (bankFilterTopic !== 'Tất cả' && q.topic !== bankFilterTopic) return false;
      if (bankFilterFlag === 'review' && !q.needsReview) return false;
      if (bankFilterFlag === 'sample' && !q.isSample) return false;
      if (bankSearch.trim()) {
        const s = bankSearch.trim().toLowerCase();
        return (
          q.content.toLowerCase().includes(s) ||
          q.topic.toLowerCase().includes(s) ||
          q.explanation.toLowerCase().includes(s)
        );
      }
      return true;
    });
  }, [questions, bankFilterTopic, bankFilterFlag, bankSearch]);

  const filteredStudentResults = useMemo(() => {
    if (!resultSearch.trim()) return studentResults;
    const s = resultSearch.trim().toLowerCase();
    return studentResults.filter(
      (r) => r.studentName.toLowerCase().includes(s) || r.studentClass.toLowerCase().includes(s)
    );
  }, [studentResults, resultSearch]);

  // ---------- Login / First-Run Setup View ----------
  if (!teacherToken) {
    if (authLoading) {
      return (
        <div className="max-w-md mx-auto py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Đang tải cổng xác thực giáo viên...
        </div>
      );
    }

    const isSetup = Boolean(authStatus?.needsSetup);

    return (
      <div className="max-w-md mx-auto py-8">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 dark:text-blue-400">
              <Lock className="w-4 h-4" />
              <span>Khu vực quản trị dành riêng cho giáo viên</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {isSetup ? 'Thiết lập mật khẩu giáo viên lần đầu' : 'Đăng nhập giáo viên'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isSetup
                ? 'Tạo mật khẩu quản trị đầu tiên để bảo vệ ngân hàng câu hỏi, cấu hình thi và bảng điểm học sinh.'
                : 'Vui lòng nhập mật khẩu giáo viên để quản lý câu hỏi và thống kê kết quả.'}
            </p>
          </div>

          {authError && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {isSetup && (
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Họ tên giáo viên
                </label>
                <input
                  type="text"
                  required
                  value={loginName}
                  onChange={(e) => setLoginName(e.target.value)}
                  placeholder="Ví dụ: Cô Nguyễn Thị Lan"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            {(!authStatus?.envPasscodeConfigured || authStatus?.envEmailConfigured) && (
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Email giáo viên {isSetup || authStatus?.envEmailConfigured ? '(bắt buộc)' : '(tùy chọn)'}
                </label>
                <input
                  type="email"
                  required={isSetup || Boolean(authStatus?.envEmailConfigured)}
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="nhinty70@fpt.edu.vn"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {isSetup ? 'Tạo mật khẩu mới (tối thiểu 6 ký tự)' : 'Mật khẩu giáo viên'}
              </label>
              <input
                type="password"
                required
                minLength={isSetup ? 6 : 1}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Nhập mật khẩu bảo mật"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm cursor-pointer"
            >
              {authSubmitting
                ? 'Đang xác thực...'
                : isSetup
                  ? 'Lưu mật khẩu và vào Quản trị'
                  : 'Đăng nhập vào trang quản trị'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const sampleCount = questions.filter((q) => q.isSample).length;
  const reviewCount = questions.filter((q) => q.needsReview).length;

  return (
    <div className="space-y-8 pb-14">
      {/* Header & Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
            Quản trị viên: {teacherName}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-0.5">
            Bảng điều khiển giáo viên
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setActiveTab('bank')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium cursor-pointer whitespace-nowrap ${
                activeTab === 'bank'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Ngân hàng câu hỏi ({questions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium cursor-pointer whitespace-nowrap ${
                activeTab === 'settings'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Cấu hình thi</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('results')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium cursor-pointer whitespace-nowrap ${
                activeTab === 'results'
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Kết quả & Thống kê ({studentResults.length})
            </button>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* TAB 1: QUESTION BANK & UPLOAD */}
      {activeTab === 'bank' && (
        <div className="space-y-8">
          {/* Upload & Template Zone */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Tải lên ngân hàng câu hỏi
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Hỗ trợ tệp Word (.docx, .doc, .dox), Excel (.xlsx), PDF có văn bản (.pdf), CSV (.csv), JSON (.json) và Văn bản (.txt).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                  Tải tệp mẫu:
                </span>
                {(['xlsx', 'txt', 'csv', 'json'] as const).map((fmt) => (
                  <a
                    key={fmt}
                    href={`/api/templates/${fmt}`}
                    download
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.{fmt}</span>
                  </a>
                ))}
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const droppedFile = e.dataTransfer.files?.[0];
                if (droppedFile) void handleFileUpload(droppedFile);
              }}
              className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
                dragging
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/40'
              }`}
            >
              <Upload className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Kéo thả tệp ngân hàng câu hỏi vào đây hoặc nhấn nút bên dưới
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Hệ thống tự động trích xuất câu hỏi, 4 phương án A/B/C/D, đáp án, lời giải thích, chủ đề và kiểm tra trùng lặp.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept=".docx,.doc,.dox,.xlsx,.xls,.pdf,.csv,.json,.txt"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileUpload(f);
                  e.target.value = '';
                }}
                className="hidden"
              />

              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" />
                <span>{uploading ? 'Đang phân tích tệp...' : 'Tải lên ngân hàng câu hỏi'}</span>
              </button>
            </div>

            {uploadError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
                {uploadError}
              </div>
            )}

            {/* Staged Import Preview & AI Explanation Review */}
            {stagedImport && (
              <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-5 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Xem trước dữ liệu đọc được ({stagedImport.totalParsed} câu)
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Hợp lệ: <strong>{stagedImport.validCount}</strong>
                      </span>
                      <span>·</span>
                      <span className="text-amber-700 dark:text-amber-400">
                        Cần kiểm tra: <strong>{stagedImport.issueCount}</strong>
                      </span>
                      <span>·</span>
                      <span className="text-rose-700 dark:text-rose-400">
                        Trùng lặp: <strong>{stagedImport.duplicateCount}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      value={publishMode}
                      onChange={(e) => setPublishMode(e.target.value as 'append' | 'replace')}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100"
                    >
                      <option value="append">Nhập thêm vào ngân hàng hiện tại</option>
                      <option value="replace">Thay thế toàn bộ ngân hàng hiện tại</option>
                    </select>

                    <button
                      type="button"
                      disabled={publishing}
                      onClick={() => void handlePublishStaged()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {publishing
                          ? 'Đang xuất bản...'
                          : 'Xác nhận lưu và xuất bản ngân hàng câu hỏi'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setStagedImport(null)}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      Hủy bản nháp
                    </button>
                  </div>
                </div>

                <div className="space-y-4 max-h-[34rem] overflow-y-auto pr-1">
                  {stagedImport.questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                          Câu {idx + 1} · {q.topic} · {q.difficulty}
                        </span>
                        <div className="flex items-center gap-2">
                          {q.needsReview && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>{q.reviewIssues?.join('; ')}</span>
                            </span>
                          )}
                          {!q.explanation && q.correctAnswer && (
                            <button
                              type="button"
                              disabled={aiBusyId === q.id}
                              onClick={() => void handleAiSuggestForStaged(q)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>
                                {aiBusyId === q.id ? 'Đang tạo AI...' : 'Đề xuất giải thích AI'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setStagedImport((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      questions: prev.questions.filter((item) => item.id !== q.id),
                                    }
                                  : prev
                              )
                            }
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            title="Loại bỏ câu này"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={q.content}
                        onChange={(e) =>
                          setStagedImport((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  questions: prev.questions.map((item) =>
                                    item.id === q.id ? { ...item, content: e.target.value } : item
                                  ),
                                }
                              : prev
                          )
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {(['A', 'B', 'C', 'D'] as OptionKey[]).map((letter) => (
                          <div key={letter} className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-500 w-4">{letter}.</span>
                            <input
                              type="text"
                              value={q.options[letter]}
                              onChange={(e) =>
                                setStagedImport((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        questions: prev.questions.map((item) =>
                                          item.id === q.id
                                            ? {
                                                ...item,
                                                options: { ...item.options, [letter]: e.target.value },
                                              }
                                            : item
                                        ),
                                      }
                                    : prev
                                )
                              }
                              className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <div>
                          <label className="block text-slate-500 mb-1">Đáp án đúng</label>
                          <select
                            value={q.correctAnswer}
                            onChange={(e) =>
                              setStagedImport((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      questions: prev.questions.map((item) =>
                                        item.id === q.id
                                          ? {
                                              ...item,
                                              correctAnswer: e.target.value as OptionKey | '',
                                            }
                                          : item
                                      ),
                                    }
                                  : prev
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                          >
                            <option value="">-- Chưa xác định --</option>
                            <option value="A">A</option>
                            <option value="B">B</option>
                            <option value="C">C</option>
                            <option value="D">D</option>
                          </select>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-slate-500 mb-1">Giải thích</label>
                          <input
                            type="text"
                            value={q.explanation}
                            placeholder="Nhập giải thích hoặc bấm Đề xuất giải thích AI..."
                            onChange={(e) =>
                              setStagedImport((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      questions: prev.questions.map((item) =>
                                        item.id === q.id
                                          ? { ...item, explanation: e.target.value }
                                          : item
                                      ),
                                    }
                                  : prev
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Existing Bank Management */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Danh sách ngân hàng câu hỏi ({questions.length} câu)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {sampleCount} câu dữ liệu mẫu · {reviewCount} câu cần kiểm tra
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {sampleCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteSampleQuestions()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa tất cả câu hỏi mẫu ({sampleCount})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setEditingQuestion(null);
                    setFormState(EMPTY_FORM);
                    setIsCreating(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm câu hỏi mới</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={bankSearch}
                  onChange={(e) => setBankSearch(e.target.value)}
                  placeholder="Tìm kiếm nội dung câu hỏi..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <select
                value={bankFilterTopic}
                onChange={(e) => setBankFilterTopic(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-800 dark:text-slate-100"
              >
                {topics.map((t) => (
                  <option key={t} value={t}>
                    Chủ đề: {t}
                  </option>
                ))}
              </select>

              <select
                value={bankFilterFlag}
                onChange={(e) => setBankFilterFlag(e.target.value as 'all' | 'review' | 'sample')}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-800 dark:text-slate-100"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="review">Cần kiểm tra ({reviewCount})</option>
                <option value="sample">Dữ liệu mẫu ({sampleCount})</option>
              </select>
            </div>

            {bankLoading ? (
              <p className="text-sm text-slate-500 py-6 text-center">Đang tải ngân hàng...</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredQuestions.map((q, idx) => (
                  <div key={q.id} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                          #{idx + 1}
                        </span>
                        <span>·</span>
                        <span>{q.topic}</span>
                        <span>·</span>
                        <span>{q.difficulty}</span>
                        <span>·</span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          Đáp án: {q.correctAnswer || 'Chưa có'}
                        </span>
                        {q.isSample && (
                          <>
                            <span>·</span>
                            <span className="text-violet-600 dark:text-violet-400 font-medium">
                              Dữ liệu mẫu
                            </span>
                          </>
                        )}
                        {q.needsReview && (
                          <>
                            <span>·</span>
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              Cần kiểm tra ({q.reviewIssues?.join(', ')})
                            </span>
                          </>
                        )}
                      </div>

                      <p className="text-sm font-medium text-slate-900 dark:text-white line-clamp-2">
                        {q.content}
                      </p>

                      {q.explanation && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                          Giải thích: {q.explanation}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setIsCreating(false);
                          setEditingQuestion(q);
                          setFormState({
                            content: q.content,
                            options: { ...q.options },
                            correctAnswer: q.correctAnswer,
                            explanation: q.explanation,
                            keyTakeaway: q.keyTakeaway,
                            topic: q.topic,
                            difficulty: q.difficulty,
                            codeSnippet: q.codeSnippet ?? '',
                            imageUrl: q.imageUrl ?? '',
                          });
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Sửa</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteQuestion(q.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </div>
                ))}

                {filteredQuestions.length === 0 && (
                  <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Không có câu hỏi nào phù hợp với bộ lọc.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: EXAM SETTINGS */}
      {activeTab === 'settings' && (
        <section className="max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Cấu hình bài kiểm tra thử 14 câu
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Thay đổi thời gian làm bài và quy tắc trộn đề áp dụng ngay cho lượt thi mới của học sinh.
            </p>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Thời gian làm bài kiểm tra (phút)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={examConfig.examDurationMinutes}
                onChange={(e) =>
                  setExamConfig((prev) => ({
                    ...prev,
                    examDurationMinutes: Number(e.target.value) || 15,
                  }))
                }
                className="w-40 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-900 dark:text-white"
              />
            </div>

            <label className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Đảo thứ tự câu hỏi
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Mỗi học sinh nhận thứ tự ngẫu nhiên 14 câu hỏi khác nhau từ ngân hàng.
                </p>
              </div>
              <input
                type="checkbox"
                checked={examConfig.shuffleQuestions}
                onChange={(e) =>
                  setExamConfig((prev) => ({ ...prev, shuffleQuestions: e.target.checked }))
                }
                className="w-5 h-5 accent-blue-600"
              />
            </label>

            <label className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Đảo thứ tự 4 phương án A, B, C, D
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Máy chủ tự động hoán vị phương án và chấm điểm chính xác theo bảng ánh xạ phiên thi.
                </p>
              </div>
              <input
                type="checkbox"
                checked={examConfig.shuffleOptions}
                onChange={(e) =>
                  setExamConfig((prev) => ({ ...prev, shuffleOptions: e.target.checked }))
                }
                className="w-5 h-5 accent-blue-600"
              />
            </label>

            <button
              type="submit"
              disabled={savingConfig}
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              {savingConfig ? 'Đang lưu...' : 'Lưu cấu hình kiểm tra'}
            </button>
          </form>
        </section>
      )}

      {/* TAB 3: STUDENT RESULTS & ANALYTICS */}
      {activeTab === 'results' && (
        <div className="space-y-8">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Bảng điểm kiểm tra của học sinh
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tìm kiếm theo họ tên hoặc lớp và xuất tệp Excel (.xlsx).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={resultSearch}
                    onChange={(e) => setResultSearch(e.target.value)}
                    placeholder="Tìm họ tên hoặc lớp..."
                    className="pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void handleExportExcel()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Xuất bảng điểm Excel</span>
                </button>
              </div>
            </div>

            {filteredStudentResults.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Chưa có kết quả bài kiểm tra nào.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Họ và tên</th>
                      <th className="py-3 px-4">Lớp</th>
                      <th className="py-3 px-4">Điểm</th>
                      <th className="py-3 px-4">Đúng / Sai</th>
                      <th className="py-3 px-4">Ngày nộp</th>
                      <th className="py-3 px-4 text-right">Xem bài</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredStudentResults.map((r) => (
                      <tr key={r.id}>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                          {r.studentName}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {r.studentClass}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                          {r.score.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {r.correctCount} đúng / {r.wrongCount + r.unansweredCount} sai
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums">
                          {new Date(r.submittedAt).toLocaleString('vi-VN')}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onViewStudentResult(r)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Chi tiết
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Hardest Questions Analytics */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Thống kê câu hỏi có tỉ lệ học sinh trả lời sai cao
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Giúp giáo viên nhận diện lỗ hổng kiến thức phổ biến để ôn tập trên lớp.
              </p>
            </div>

            {hardestQuestions.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                Chưa có dữ liệu thống kê lượt trả lời.
              </p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={hardestQuestions.slice(0, 6).map((h, i) => ({
                        label: `Câu #${i + 1}`,
                        wrongRate: h.wrongRate,
                      }))}
                      margin={{ top: 10, right: 16, left: -12, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(val) => [`${val}%`, 'Tỉ lệ sai']} />
                      <Bar dataKey="wrongRate" fill="#E11D48" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="lg:col-span-7 divide-y divide-slate-200 dark:divide-slate-800">
                  {hardestQuestions.map((h, idx) => (
                    <div key={h.id} className="py-3 flex items-start justify-between gap-4 text-sm">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-white line-clamp-2">
                          <span className="font-mono text-rose-600 mr-2">#{idx + 1}</span>
                          {h.content}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {h.topic} · {h.difficulty}
                        </p>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <p className="font-bold text-rose-600 dark:text-rose-400">{h.wrongRate}% sai</p>
                        <p className="text-xs text-slate-500">
                          {h.wrongCount}/{h.attemptCount} lượt
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modal Add / Edit Question */}
      {(isCreating || editingQuestion) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {editingQuestion ? 'Chỉnh sửa câu hỏi' : 'Thêm câu hỏi mới'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsCreating(false);
                  setEditingQuestion(null);
                }}
                className="text-sm text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                Đóng
              </button>
            </div>

            <form onSubmit={handleSaveQuestionForm} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Nội dung câu hỏi
                </label>
                <textarea
                  required
                  rows={3}
                  value={formState.content}
                  onChange={(e) => setFormState((p) => ({ ...p, content: e.target.value }))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Đoạn mã lập trình (Python / SQL / HTML - tùy chọn)
                </label>
                <textarea
                  rows={3}
                  value={formState.codeSnippet ?? ''}
                  onChange={(e) => setFormState((p) => ({ ...p, codeSnippet: e.target.value }))}
                  placeholder="Ví dụ: SELECT * FROM hoc_sinh;"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(['A', 'B', 'C', 'D'] as OptionKey[]).map((letter) => (
                  <div key={letter}>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Phương án {letter}
                    </label>
                    <input
                      type="text"
                      required
                      value={formState.options[letter]}
                      onChange={(e) =>
                        setFormState((p) => ({
                          ...p,
                          options: { ...p.options, [letter]: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Đáp án đúng
                  </label>
                  <select
                    value={formState.correctAnswer}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, correctAnswer: e.target.value as OptionKey }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="C">C</option>
                    <option value="D">D</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Chủ đề kiến thức
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.topic}
                    onChange={(e) => setFormState((p) => ({ ...p, topic: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Mức độ
                  </label>
                  <select
                    value={formState.difficulty}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        difficulty: e.target.value as DifficultyLevel,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="Nhận biết">Nhận biết</option>
                    <option value="Thông hiểu">Thông hiểu</option>
                    <option value="Vận dụng">Vận dụng</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Lời giải thích
                  </label>
                  <button
                    type="button"
                    disabled={aiBusyId === 'modal'}
                    onClick={() => void handleAiSuggestForModal()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {aiBusyId === 'modal' ? 'Đang tạo AI...' : 'Đề xuất giải thích bằng AI'}
                    </span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={formState.explanation}
                  onChange={(e) => setFormState((p) => ({ ...p, explanation: e.target.value }))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Kiến thức cần ghi nhớ
                </label>
                <input
                  type="text"
                  value={formState.keyTakeaway}
                  onChange={(e) => setFormState((p) => ({ ...p, keyTakeaway: e.target.value }))}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setEditingQuestion(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingForm ? 'Đang lưu...' : 'Lưu câu hỏi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
