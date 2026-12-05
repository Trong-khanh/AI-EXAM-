# CLAUDE.md — THPT Review (ôn luyện THPT 2027)

Ứng dụng cá nhân, một người dùng, chạy public bằng gói miễn phí: Render (web và worker chung một service), Neon (Postgres), Cloudflare R2 (file đề). Kế hoạch đầy đủ: `docs/PLAN.md`; cách deploy: `README.md`.

## Ràng buộc dự án (ghi đè luật toàn cục khi xung đột)

- Stack đã duyệt: Next.js (App Router) + TypeScript, Tailwind, Prisma 7 + PostgreSQL (adapter `pg`), Zod, Vitest, `aws4fetch` (ký request R2). Không đổi framework hay thêm dependency khi chưa duyệt.
- **Chi phí:** hosting và OCR phải miễn phí. DeepSeek do chủ dự án trả tiền, nên hạn chế gọi AI: ưu tiên quy tắc/regex, cache theo `(question, model, prompt_version)`.
- **Schema:** `prisma/schema.prisma` là nguồn sự thật. Mọi thay đổi schema phải qua migration và được duyệt.
- **Secret:** `DATABASE_URL`, `DEEPSEEK_API_KEY`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` chỉ ở server và trong `.env` (đã gitignore) hoặc biến môi trường của Render. Không đưa vào client bundle, không log.
- **Deploy:** web và worker chạy chung một Web Service free của Render qua `scripts/start-render.mjs`. RAM gói free rất hạn chế, nên không thêm tiến trình hay thư viện nặng vào worker khi chưa đo. Không dùng dịch vụ ping để giữ web thức: tốn giờ free dùng chung cả workspace và giữ Neon thức liên tục, vượt hạn mức compute.
- **Múi giờ:** phiên DB luôn ở UTC (`-c timezone=UTC` trong `src/lib/db.ts`). `DATABASE_URL` không được có tham số `options=` vì sẽ ghi đè cài đặt này; với Neon, dùng URL kết nối thẳng (host không có `-pooler`). Giờ hiển thị cho người dùng luôn format với `timeZone: "Asia/Ho_Chi_Minh"`.
- **Đề thi:** file đề gốc (có bản quyền) không commit. Đặt trong `tests/fixtures/` và đã nằm trong `.gitignore`.
- **Chi phí AI:** tối đa `AI_DAILY_LIMIT` (mặc định 50) lần gọi DeepSeek mỗi ngày theo giờ Việt Nam; hết lượt thì job giải đề hoãn sang ngày hôm sau.
- **Không có bước duyệt tay:** tải đề lên là tách câu, tự kiểm tra chất lượng rồi AI giải. Câu nghi ngờ được gắn cờ "cần xem lại" (`pending`) nhưng vẫn làm được; câu không đọc được bị loại (`rejected`).
- **Đáp án:** đáp án in trong đề (`official`) hoặc người dùng tự sửa luôn được ưu tiên, và AI không bao giờ ghi đè. Đề không có đáp án thì dùng đáp án AI giải (`source = 'ai'`, `verified = false`) để chấm, và giao diện phải ghi rõ "đáp án do AI giải". AI giải khác đáp án của đề thì câu bị gắn cờ cần xem lại.

## Lệnh

- `npm run dev` — chạy app.
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` — kiểm tra trước khi báo xong.
- `npm run db:migrate` (dev), `npm run db:deploy` (production), `npm run db:seed` (chạy lặp lại an toàn).
- `npm run format` / `format:check` — Prettier. Bỏ qua `src/generated/` và `prisma/migrations/`.
- `node scripts/start-render.mjs` — chạy web và worker chung (cần `npm run build` trước); đây là lệnh start trên Render, gọi thẳng `node` để không tốn thêm một tiến trình `npm`. Chạy tay ở máy có thể dùng `npm run start:render`.

## Cấu trúc

- `src/app/` — route UI và Route Handlers; chỉ gọi `src/server/`.
- `src/server/auth/` — băm mật khẩu (scrypt), cookie phiên ký HMAC. Mỗi route/page tự kiểm tra phiên, không dùng middleware.
- `src/server/documents/` — kiểm tra loại file theo magic bytes, lưu và chống trùng theo sha256.
- `src/server/pipeline/` — job của worker: `extract` (trích text/OCR) → `parse` (tách câu, kiểm tra chất lượng) → `enrich` (AI giải và viết lời giải, mỗi job một lần gọi AI).
- `src/server/storage/` — interface lưu file; `getStorage()` dùng R2 khi có đủ 4 biến `R2_*`, không thì lưu vào `STORAGE_DIR` trên ổ đĩa.
- `src/lib/` — `env.ts` (validate env bằng Zod), `db.ts` (Prisma singleton).
- `src/generated/prisma/` — Prisma Client sinh ra, không sửa tay.
- `prisma/` — schema, migration, seed và dữ liệu seed.
- `tests/unit/` — test thuần (không cần DB). Test có DB sẽ đặt trong `tests/integration/` ở phase sau.

## Git

- Làm việc trên nhánh `feature/phase-0-foundation` (hoặc nhánh tương ứng phase). Không commit, push, hay force-push khi chưa được yêu cầu.
