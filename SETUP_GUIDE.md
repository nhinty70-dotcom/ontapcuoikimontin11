# Hướng dẫn cấu hình Supabase, chạy cục bộ và triển khai lên Vercel

## 1. Cấu hình Supabase (Cơ sở dữ liệu PostgreSQL)

1. Tạo dự án mới trên [Supabase](https://supabase.com).
2. Mở **SQL Editor** trong Dashboard Supabase, dán toàn bộ nội dung tệp `supabase/schema.sql` và nhấn **Run** để khởi tạo các bảng:
   - `questions`: Lưu ngân hàng câu hỏi Tin học 11 (đáp án đúng và lời giải thích được bảo vệ bởi RLS).
   - `exam_sessions`: Quản lý phiên làm bài kiểm tra thử 14 câu và thứ tự đảo phương án phía máy chủ.
   - `exam_results`: Lưu kết quả thi, điểm số và chi tiết từng câu làm bài của học sinh.
   - `app_config`: Lưu cấu hình đề thi và thông tin xác thực giáo viên đã băm (`scrypt`).
3. Vào **Project Settings > API** để lấy:
   - `Project URL` -> gán cho biến `SUPABASE_URL`
   - `service_role` secret key -> gán cho biến `SUPABASE_SERVICE_ROLE_KEY` (chỉ đặt ở máy chủ, tuyệt đối không gắn tiền tố `VITE_`).

## 2. Cấu hình biến môi trường

Tạo tệp `.env` từ `.env.example`:

```env
GEMINI_API_KEY="khóa_gemini_api_của_bạn"
SUPABASE_URL="https://your-project.supabase.co"
SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
TEACHER_PASSCODE="mật_khẩu_giáo_viên_tùy_chọn"
```

> Lưu ý: Nếu để trống `TEACHER_PASSCODE`, giáo viên đầu tiên truy cập mục **Giáo viên** có thể thiết lập mật khẩu trực tiếp trên giao diện. Nếu để trống `SUPABASE_URL`, hệ thống tự động lưu trữ bền vững vào tệp `data/db.json` trên máy chủ để bạn kiểm thử ngay lập tức.

## 3. Chạy ứng dụng trên máy tính

```bash
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:3000`.

Để chạy bản sản xuất:

```bash
npm run build
NODE_ENV=production npm start
```

## 4. Quản lý mã nguồn bằng GitHub & Triển khai lên Vercel

1. Đẩy mã nguồn lên kho lưu trữ GitHub:
   ```bash
   git init
   git add .
   git commit -m "Khoi tao ung dung Tin hoc 11"
   git branch -M main
   git remote add origin https://github.com/<ten-tai-khoan>/tin-hoc-11-on-tap.git
   git push -u origin main
   ```
2. Đăng nhập [Vercel](https://vercel.com), chọn **Add New > Project** và kết nối kho GitHub vừa tạo.
3. Trong mục **Environment Variables** trên Vercel, khai báo các biến:
   - `GEMINI_API_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `TEACHER_PASSCODE`
4. Nhấn **Deploy**. Vercel sẽ tự động build giao diện Vite và ánh xạ toàn bộ `/api/*` tới máy chủ Express bảo mật.
