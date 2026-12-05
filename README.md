# THPT Review

Web ôn luyện THPT 2027 cho cá nhân. Kế hoạch và kiến trúc: [docs/PLAN.md](docs/PLAN.md). Quy tắc dự án: [CLAUDE.md](CLAUDE.md).

## Chạy local

Yêu cầu: Node 20+ (đã kiểm tra trên Node 26), PostgreSQL local.

```bash
cp .env.example .env        # sửa DATABASE_URL cho đúng máy
npm install
npm run db:deploy           # áp dụng migration
npm run db:seed             # môn và chủ đề mẫu
APP_USER_EMAIL=... APP_USER_PASSWORD=... npm run user:create   # tài khoản duy nhất (mật khẩu >= 12 ký tự)
npm run dev
```

## Phiên và lưu trữ

- Đăng nhập tại `/login`, cookie `thpt_session` ký HMAC bằng `SESSION_SECRET` (>= 32 ký tự).
- File upload lưu tại `STORAGE_DIR` (mặc định `storage/`, đã gitignore). Giới hạn 4 MB.
- Đặt đủ 4 biến `R2_*` thì file lưu lên Cloudflare R2 thay cho ổ đĩa.

## Deploy (Render + Neon + R2, đều gói free)

1. **Neon:** tạo project ở vùng Singapore. Lấy connection string **kết nối thẳng** (host không có `-pooler`), và không thêm
   tham số `options=` vào URL: app tự đặt phiên DB ở UTC, tham số này sẽ ghi đè.
2. **Cloudflare R2:** tạo một bucket ở vùng mặc định (không chọn jurisdiction EU hay FedRAMP: app chỉ dùng endpoint
   mặc định `<account_id>.r2.cloudflarestorage.com`), rồi tạo API token chỉ có quyền Object Read & Write trên đúng bucket đó.
3. **Render:** tạo Web Service, runtime Node, vùng Singapore, nhánh `feature/phase-0-foundation`.
   - Build command: `npm ci --include=dev && npm run db:generate && npm run db:deploy && npm run build`
     (cần gói dev vì worker chạy bằng `tsx`; migration lỗi thì build dừng và bản cũ vẫn chạy).
   - Start command: `node scripts/start-render.mjs` (chạy web và worker chung một service).
   - Biến môi trường: `DATABASE_URL`, `SESSION_SECRET`, `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`, `AI_DAILY_LIMIT`,
     `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `STORAGE_DIR=/tmp/thpt-storage`
     (trên Render chỉ còn dùng làm cache dữ liệu OCR), `NODE_VERSION` (bằng bản Node đang dùng ở máy).
4. **Dữ liệu lần đầu**, chạy từ máy với `DATABASE_URL` của Neon: `npm run db:seed`, rồi `npm run user:create`.

Lưu ý:

- Web service free ngủ sau 15 phút không có request; worker dừng theo, job còn dở chạy tiếp khi web thức lại.
- Không dùng dịch vụ ping để giữ web thức: tốn giờ free dùng chung cả workspace và giữ Neon thức liên tục.

## Kiểm tra

```bash
npm run typecheck && npm run lint && npm test && npm run build
```
