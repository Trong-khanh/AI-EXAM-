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

## Kiểm tra

```bash
npm run typecheck && npm run lint && npm test && npm run build
```
