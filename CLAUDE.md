# CLAUDE.md — THPT Review (ôn luyện THPT 2027)

Ứng dụng cá nhân, một người dùng, chạy public trên Vercel miễn phí. Kế hoạch đầy đủ: `docs/PLAN.md`.

## Ràng buộc dự án (ghi đè luật toàn cục khi xung đột)

- Stack đã duyệt: Next.js (App Router) + TypeScript, Tailwind, Prisma 7 + PostgreSQL (adapter `pg`), Zod, Vitest. Không đổi framework hay thêm dependency khi chưa duyệt.
- **Chi phí:** hosting và OCR phải miễn phí. DeepSeek do chủ dự án trả tiền, nên hạn chế gọi AI: ưu tiên quy tắc/regex, cache theo `(question, model, prompt_version)`.
- **Schema:** `prisma/schema.prisma` là nguồn sự thật. Mọi thay đổi schema phải qua migration và được duyệt.
- **Secret:** `DATABASE_URL`, `DEEPSEEK_API_KEY` chỉ ở server và trong `.env` (đã gitignore). Không đưa vào client bundle, không log.
- **Đề thi:** file đề gốc (có bản quyền) không commit. Đặt trong `tests/fixtures/` và đã nằm trong `.gitignore`.
- **Đáp án AI** luôn `verified = false` cho tới khi người dùng duyệt; không ghi đè đáp án `official`.

## Lệnh

- `npm run dev` — chạy app.
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` — kiểm tra trước khi báo xong.
- `npm run db:migrate` (dev), `npm run db:deploy` (production), `npm run db:seed` (chạy lặp lại an toàn).
- `npm run format` / `format:check` — Prettier. Bỏ qua `src/generated/` và `prisma/migrations/`.

## Cấu trúc

- `src/app/` — route UI và Route Handlers; chỉ gọi `src/server/`.
- `src/server/auth/` — băm mật khẩu (scrypt), cookie phiên ký HMAC. Mỗi route/page tự kiểm tra phiên, không dùng middleware.
- `src/server/documents/` — kiểm tra loại file theo magic bytes, lưu và chống trùng theo sha256.
- `src/server/storage/` — interface lưu file; hiện có bản local.
- `src/lib/` — `env.ts` (validate env bằng Zod), `db.ts` (Prisma singleton).
- `src/generated/prisma/` — Prisma Client sinh ra, không sửa tay.
- `prisma/` — schema, migration, seed và dữ liệu seed.
- `tests/unit/` — test thuần (không cần DB). Test có DB sẽ đặt trong `tests/integration/` ở phase sau.

## Git

- Làm việc trên nhánh `feature/phase-0-foundation` (hoặc nhánh tương ứng phase). Không commit, push, hay force-push khi chưa được yêu cầu.
