-- Schema SQL cho Supabase (PostgreSQL) - TIN HỌC 11 – CHINH PHỤC CUỐI KÌ
-- Chạy tệp này trong Supabase SQL Editor khi triển khai thực tế với Supabase.

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  content TEXT NOT NULL,
  options JSONB NOT NULL,
  correct_answer TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  key_takeaway TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT 'Kiến thức chung',
  difficulty TEXT NOT NULL DEFAULT 'Nhận biết',
  code_snippet TEXT,
  image_url TEXT,
  is_sample BOOLEAN NOT NULL DEFAULT FALSE,
  needs_review BOOLEAN NOT NULL DEFAULT FALSE,
  review_issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  wrong_count INTEGER NOT NULL DEFAULT 0,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS exam_sessions (
  session_id TEXT PRIMARY KEY,
  student_name TEXT NOT NULL,
  student_class TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 15,
  submitted BOOLEAN NOT NULL DEFAULT FALSE,
  question_items JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS exam_results (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  student_class TEXT NOT NULL,
  score NUMERIC(5, 2) NOT NULL,
  total_questions INTEGER NOT NULL DEFAULT 14,
  correct_count INTEGER NOT NULL,
  wrong_count INTEGER NOT NULL,
  unanswered_count INTEGER NOT NULL,
  accuracy_percent NUMERIC(5, 2) NOT NULL,
  time_spent_seconds INTEGER NOT NULL,
  duration_minutes INTEGER NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  encouragement TEXT NOT NULL,
  details JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bật Row Level Security (RLS) để chặn truy cập trực tiếp từ trình duyệt (chỉ cho phép server qua Service Role Key)
ALTER TABLE questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE exam_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_config ENABLE ROW LEVEL SECURITY;

-- Không mở chính sách SELECT trực tiếp cột correct_answer ra anon key để đảm bảo không lộ đáp án khi thi.
-- Mọi truy vấn từ ứng dụng web đi qua Express Backend (/api/*) sử dụng SUPABASE_SERVICE_ROLE_KEY.
