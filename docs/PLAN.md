# Kế hoạch dự án: Web ôn luyện THPT 2027

> Trạng thái: **ĐỀ XUẤT, chưa triển khai**. Mọi thay đổi kiến trúc, schema, dependency cần được duyệt trước khi làm (xem `architecture-rules.md`).

## 1. Mục tiêu và phạm vi

Website cá nhân giúp ôn luyện thi THPT 2027:

1. **Upload tài liệu**: PDF, DOC/DOCX, PDF scan, ảnh (JPG/PNG).
2. **Trích xuất đề thi** từ tài liệu (text, OCR) và chuyển thành câu hỏi có cấu trúc.
3. **Luyện thi**: làm bài, chấm đúng/sai tự động.
4. **AI DeepSeek**: giải thích đáp án, phân tích điểm yếu theo môn/chủ đề, đề xuất cách khắc phục.
5. **Cào đề** từ nguồn công khai uy tín kèm đáp án nếu có, đưa vào hàng đợi duyệt.
6. **Dashboard**: tỉ lệ đúng/sai, thống kê theo môn và phần/chủ đề, xu hướng theo thời gian.

**Acceptance criteria tổng (MVP):** upload một đề PDF text và một ảnh scan → ra danh sách câu hỏi → làm bài → nộp → thấy điểm, đáp án, giải thích AI, và dashboard cập nhật đúng số liệu.

### Giả định (cần xác nhận)

- Dùng cho **một người dùng (cá nhân)** hoặc vài tài khoản nhỏ; không làm multi-tenant ở MVP.
- Môn: Ngữ văn, Tiếng Anh, Lịch sử, Địa lí (chốt 2026-12-02; danh sách nằm trong `prisma/seed-data.ts`, không hard-code). Ngữ văn thi tự luận nên chưa có danh mục chủ đề và chưa chấm được.
- Định dạng đề 2027 chưa công bố: loại câu (trắc nghiệm 4 đáp án, đúng/sai nhiều ý, trả lời ngắn) được lưu theo `question_type` và cấu hình, không hard-code.
- Ngôn ngữ giao diện: tiếng Việt.

### Rủi ro pháp lý và độ tin cậy (quan trọng)

- **Cào đề**: chỉ cào nguồn cho phép (đọc `robots.txt` và điều khoản sử dụng), giới hạn tần suất, lưu `source_url` và trạng thái bản quyền. Không công khai lại đề cào được. Đề chính thức thuộc Bộ GD&ĐT / cơ quan tổ chức thi; dùng cho mục đích học cá nhân.
- **Đáp án AI không phải đáp án chính thức.** Mọi đáp án/giải thích do DeepSeek sinh ra được gắn nhãn `ai_generated`, `verified = false` cho tới khi người dùng duyệt hoặc đối chiếu nguồn có độ tin cậy.
- **Dữ liệu OCR sai** là thường gặp: câu hỏi OCR cần bước người dùng sửa trước khi dùng để chấm.

---

## 2. Công nghệ đề xuất

| Lớp                 | Lựa chọn                                                                                                      | Lý do                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Framework           | **Next.js (App Router) + TypeScript**                                                                         | Một codebase cho UI và API, dễ deploy, nhiều thư viện                  |
| UI                  | Tailwind CSS + shadcn/ui, Recharts (biểu đồ), KaTeX (công thức toán)                                          | Nhanh, đẹp, có sẵn component dashboard và công thức                    |
| Validate            | **Zod**                                                                                                       | Validate input API, response DeepSeek, JSON parse từ OCR               |
| ORM / DB            | **PostgreSQL + Prisma**                                                                                       | Quan hệ rõ ràng, thống kê bằng SQL, migration có kiểm soát             |
| Auth                | Auth.js (credentials hoặc Google)                                                                             | Đơn giản cho cá nhân; RLS không cần vì không có multi-tenant           |
| Lưu file            | Ổ đĩa local (dev) → S3-compatible (Cloudflare R2) khi deploy                                                  | Chi phí thấp, đổi backend qua một interface                            |
| Trích xuất PDF text | `pdf-parse` hoặc `pdfjs-dist`                                                                                 | Lấy text trực tiếp từ PDF có lớp chữ                                   |
| PDF scan / ảnh      | **OCR**: Tesseract (`vie+eng`) qua `tesseract.js` hoặc binary; phương án tốt hơn: Google Document AI / Vision | Tesseract miễn phí; cần thử chất lượng tiếng Việt và công thức trước   |
| DOC/DOCX            | `mammoth`                                                                                                     | Chuyển DOCX sang text/HTML                                             |
| AI                  | **DeepSeek API** (tương thích OpenAI SDK, `baseURL` của DeepSeek)                                             | Theo yêu cầu. Model ID: xác minh trên tài liệu DeepSeek trước khi dùng |
| Cào web             | `fetch` + `cheerio`; `playwright` chỉ khi trang cần JS                                                        | Nhẹ trước, nặng sau                                                    |
| Job nền             | **Bảng `jobs` trong Postgres + worker đơn giản**                                                              | Không thêm Redis/queue khi chưa cần (architecture-rules)               |
| Test                | Vitest (unit) + Playwright (e2e)                                                                              | Chuẩn phổ biến với Next.js                                             |
| Lint/format         | ESLint + Prettier (theo config có sẵn của repo khi tạo)                                                       |                                                                        |

**Không chọn ở MVP:** microservice, Redis, message queue, Kubernetes, multi-tenant, vector DB. Chỉ thêm khi có nhu cầu đo được.

**Chi phí ước tính:** Postgres và hosting nhỏ (có gói miễn phí/rẻ); chi phí chính là token DeepSeek. Cần cache kết quả AI theo `question_id` + `prompt_version` để không gọi lặp.

---

## 3. Kiến trúc tổng quan

```
[Browser]
   │  Next.js UI (React)
   ▼
[Next.js server: Route Handlers / Server Actions]
   ├── Upload service ──► Storage (local / R2)
   ├── Job table (Postgres) ◄── Worker (poll mỗi N giây)
   │                              ├── Extractor (PDF text / OCR / DOCX)
   │                              ├── Parser (tách câu hỏi, DeepSeek + Zod)
   │                              └── Scraper (adapter theo nguồn, robots.txt)
   ├── Practice service (chấm đúng/sai, ghi attempt)
   ├── AI service (DeepSeek: giải thích, phân tích yếu điểm, cache)
   └── Stats service (SQL aggregate → Dashboard)
   ▼
[PostgreSQL]
```

**Nguyên tắc:** API key DeepSeek chỉ ở server. Mọi response AI và OCR được validate bằng Zod trước khi ghi DB. Mọi call mạng có timeout và retry giới hạn.

---

## 4. Cấu trúc thư mục đề xuất

```
ai-exam/
├── CLAUDE.md                     # luật riêng của dự án (tạo ở Phase 0)
├── .claude/
│   ├── PROJECT.md                # stack, lệnh chạy, vùng cấm (bootstrap-project.py sinh)
│   └── agents/                   # subagent riêng của dự án (xem mục 6)
├── docs/
│   ├── PLAN.md                   # file này
│   ├── adr/                      # quyết định kiến trúc (ADR-001...)
│   └── data-sources.md           # danh sách nguồn cào + trạng thái robots/ToS
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts                   # môn, chủ đề mẫu
├── src/
│   ├── app/
│   │   ├── (auth)/login/
│   │   ├── (app)/
│   │   │   ├── dashboard/        # thống kê
│   │   │   ├── documents/        # danh sách + upload + trạng thái xử lý
│   │   │   ├── documents/[id]/review/   # sửa câu hỏi sau OCR
│   │   │   ├── practice/[attemptId]/    # làm bài
│   │   │   ├── exams/            # danh sách đề đã có
│   │   │   ├── sources/          # cào đề + hàng đợi duyệt
│   │   │   └── analysis/         # báo cáo AI điểm yếu
│   │   └── api/                  # Route Handlers (upload, attempts, ai, stats)
│   ├── server/                   # logic nghiệp vụ, không import từ UI
│   │   ├── documents/            # upload, lưu file, quản lý job
│   │   ├── extraction/           # pdf.ts, ocr.ts, docx.ts
│   │   ├── parsing/              # tách câu hỏi + schema Zod
│   │   ├── practice/             # chấm bài
│   │   ├── ai/                   # deepseek client, prompt, cache
│   │   ├── scraping/             # adapter theo nguồn, robots, rate limit
│   │   ├── stats/                # truy vấn thống kê
│   │   └── storage/              # interface local | r2
│   ├── workers/
│   │   └── run.ts                # vòng lặp lấy job từ bảng jobs
│   ├── lib/
│   │   ├── db.ts                 # Prisma client singleton
│   │   ├── env.ts                # validate env bằng Zod
│   │   └── http.ts               # fetch có timeout + retry
│   └── components/               # UI dùng chung (không chứa nghiệp vụ)
├── scripts/
│   └── scrape.ts                 # chạy cào thủ công/cron
├── tests/
│   ├── unit/                     # parser, chấm điểm, stats
│   ├── fixtures/                 # PDF/ảnh/DOCX mẫu (không chứa đề bản quyền)
│   └── e2e/                      # Playwright: upload → làm bài → dashboard
├── .env.example                  # chỉ tên biến, không có giá trị thật
├── package.json
└── README.md
```

**Quy tắc phân lớp:** `app/` chỉ gọi `server/`; `server/` không import React; `workers/` gọi `server/` như API nội bộ. Dữ liệu từ DeepSeek và scraper đi qua `parsing/` + Zod trước khi vào `server/` nghiệp vụ.

---

## 5. Thiết kế database (PostgreSQL)

Bảng chính, quan hệ:

```
users 1─* documents 1─* jobs
documents 1─* questions *─1 subjects
                  │ *─1 topics (thuộc subject)
questions 1─* answer_keys            (đáp án; có nguồn và trạng thái verify)
questions 1─* ai_explanations        (giải thích AI, có prompt_version)
users 1─* attempts 1─* attempt_answers *─1 questions
scrape_sources 1─* scrape_runs 1─* questions (source_id)
```

### Chi tiết

```sql
-- Người dùng (cá nhân: có thể chỉ 1 dòng)
users (
  id uuid PK, email text UNIQUE, password_hash text NULL,
  created_at timestamptz default now()
)

-- Môn và chủ đề để thống kê "yếu ở phần nào"
subjects (
  id smallint PK, code text UNIQUE,   -- 'MATH', 'LIT', 'ENG', ...
  name_vi text NOT NULL
)
topics (
  id int PK, subject_id smallint FK subjects, code text,
  name_vi text NOT NULL, parent_id int NULL FK topics,  -- phần > chủ đề con
  UNIQUE (subject_id, code)
)

-- Tài liệu upload
documents (
  id uuid PK, user_id uuid FK users, original_name text,
  mime_type text, size_bytes bigint, storage_key text UNIQUE,
  sha256 char(64),                       -- chống upload trùng
  kind text CHECK (kind IN ('exam','answer_key','other')),
  status text CHECK (status IN ('uploaded','extracting','parsing','ready','failed')),
  error text NULL, created_at timestamptz default now(),
  UNIQUE (user_id, sha256)
)

-- Job nền (thay queue ở MVP)
jobs (
  id bigserial PK, type text,            -- 'extract','parse','scrape','ai_explain'
  payload jsonb, status text CHECK (status IN ('queued','running','done','failed')),
  attempts int default 0, run_after timestamptz default now(),
  locked_at timestamptz NULL, last_error text NULL,
  created_at timestamptz default now()
)
CREATE INDEX jobs_pick ON jobs (status, run_after);

-- Trang đã trích xuất (để sửa và truy vết nguồn)
document_pages (
  id bigserial PK, document_id uuid FK documents ON DELETE CASCADE,
  page_no int, method text CHECK (method IN ('pdf_text','ocr','docx')),
  raw_text text, confidence real NULL,
  UNIQUE (document_id, page_no)
)

-- Câu hỏi (dùng chung cho đề upload và đề cào)
questions (
  id uuid PK,
  subject_id smallint FK subjects, topic_id int NULL FK topics,
  exam_year int NULL,                    -- năm đề nếu biết
  question_type text CHECK (question_type IN ('mcq','true_false_group','short_answer')),
  stem text NOT NULL,                    -- nội dung câu (LaTeX cho công thức)
  options jsonb NULL,                    -- ví dụ [{"key":"A","text":"..."}]
  difficulty smallint NULL CHECK (difficulty BETWEEN 1 AND 4),
  origin text CHECK (origin IN ('upload','scrape','manual')),
  document_id uuid NULL FK documents,    -- nguồn upload
  source_id int NULL FK scrape_sources,  -- nguồn cào
  source_url text NULL,
  source_page int NULL,                  -- trang trong tài liệu
  license_note text NULL,
  review_status text CHECK (review_status IN ('pending','approved','rejected')) DEFAULT 'approved',
  created_at timestamptz default now()
)
CREATE INDEX questions_subject_topic ON questions (subject_id, topic_id);

-- Đáp án: có thể nhiều nguồn cho một câu, phải biết nguồn nào
answer_keys (
  id bigserial PK, question_id uuid FK questions ON DELETE CASCADE,
  correct_option text NULL,              -- 'A'...'D' cho mcq
  correct_value jsonb NULL,              -- đúng/sai từng ý, hoặc đáp án ngắn
  source text CHECK (source IN ('official','scraped','ai','user')),
  verified boolean NOT NULL DEFAULT false,
  created_at timestamptz default now()
)

-- Giải thích AI, cache theo câu + phiên bản prompt
ai_explanations (
  id bigserial PK, question_id uuid FK questions ON DELETE CASCADE,
  model text, prompt_version text, body_md text,
  input_tokens int, output_tokens int, created_at timestamptz default now(),
  UNIQUE (question_id, model, prompt_version)
)

-- Lượt làm bài
attempts (
  id uuid PK, user_id uuid FK users,
  mode text CHECK (mode IN ('practice','mock_exam')),
  subject_id smallint NULL FK subjects,
  started_at timestamptz default now(), submitted_at timestamptz NULL,
  score numeric(5,2) NULL
)

-- Từng câu trong lượt làm bài: nguồn sự thật cho dashboard
attempt_answers (
  id bigserial PK, attempt_id uuid FK attempts ON DELETE CASCADE,
  question_id uuid FK questions, topic_id int NULL FK topics,  -- chép lại để thống kê nhanh
  user_answer jsonb, is_correct boolean NULL, time_spent_s int NULL,
  answered_at timestamptz default now(),
  UNIQUE (attempt_id, question_id)
)
CREATE INDEX aa_user_topic ON attempt_answers (topic_id, is_correct);

-- Báo cáo phân tích AI theo kỳ
ai_reports (
  id uuid PK, user_id uuid FK users, period_start date, period_end date,
  weak_topics jsonb, recommendations_md text, model text, prompt_version text,
  created_at timestamptz default now()
)

-- Nguồn cào và lần chạy
scrape_sources (
  id serial PK, name text, base_url text UNIQUE,
  robots_checked_at timestamptz NULL, robots_allowed boolean NULL,
  tos_note text NULL, enabled boolean DEFAULT false
)
scrape_runs (
  id bigserial PK, source_id int FK scrape_sources,
  started_at timestamptz, finished_at timestamptz NULL,
  items_found int default 0, items_imported int default 0, error text NULL
)
```

**Thống kê dashboard** tính bằng SQL trên `attempt_answers` (không lưu số tổng hợp để tránh lệch dữ liệu):

- Tỉ lệ đúng tổng: `avg(is_correct)` theo khoảng thời gian.
- Theo môn/chủ đề: `group by subject_id, topic_id`, lọc `is_correct IS NOT NULL`.
- Xu hướng: `group by date_trunc('week', answered_at)`.
- Chỉ dùng materialized view nếu chậm; hiện chưa cần.

**Lưu ý dữ liệu:** `attempt_answers.topic_id` chép từ `questions.topic_id` lúc nộp bài để thống kê không đổi khi sửa phân loại sau này (hoặc cập nhật có chủ đích). Quyết định này cần ghi trong ADR.

---

## 6. Đội subagent / multi-agent

Theo cách Claude Code làm việc: **một orchestrator (phiên chính)** điều phối, các subagent làm việc có phạm vi hẹp, mỗi agent trả về kết quả để orchestrator kiểm chứng.

| Vai trò      | Agent (có sẵn)            | Làm gì                                                     | Khi nào                         |
| ------------ | ------------------------- | ---------------------------------------------------------- | ------------------------------- |
| Orchestrator | Phiên chính               | Chia phase, giữ task list, quyết định gate, tổng hợp       | Luôn luôn                       |
| Lập kế hoạch | `planner` (chỉ đọc)       | Plan chi tiết từng phase, file critical                    | Đầu mỗi phase lớn               |
| Backend      | `backend-engineer`        | API, parser, extraction, job worker, DB                    | Phase 1–4, 6                    |
| Frontend     | `frontend-engineer`       | Upload UI, làm bài, dashboard, kiểm tra ở desktop và phone | Phase 1, 3, 5                   |
| QA           | `qa`                      | Viết test còn thiếu, sửa test flaky                        | Sau mỗi phase                   |
| Review       | `code-reviewer` (chỉ đọc) | Review diff logic, bảo mật, SQL                            | Với diff auth, AI, SQL, scraper |
| Kiểm chứng   | `verifier` (chỉ đọc)      | Chạy test/typecheck/lint/build và đọc output               | Gate 5 mỗi phase                |
| Test runner  | `test-runner`             | Chạy build/test, báo nguyên nhân lỗi                       | Khi cần chạy nhanh              |
| Tìm code     | `explore`                 | Dò file/pattern trong repo                                 | Khi cần tìm rộng                |

**Quy tắc phối hợp:**

- Backend và frontend làm **song song** sau khi thống nhất **hợp đồng API** (JSON schema) ở `docs/adr/`. Mỗi agent làm việc trong worktree riêng (`isolation: worktree`) để không đè file.
- Orchestrator không tin kết quả subagent khi chưa xem `git diff` thật.
- Không spawn agent để kiểm tra lại việc đã tự verify.
- Agent nào cũng đọc `CLAUDE.md` và `.claude/PROJECT.md` của repo trước khi làm.

**Subagent riêng của dự án (tạo sau Phase 0, nếu cần):**

- `parser-auditor`: kiểm tra chất lượng tách câu hỏi trên bộ fixture (đúng/sai số câu, đúng đáp án).
- `scraper-compliance`: trước khi bật nguồn mới, kiểm tra robots.txt và ghi `tos_note`.

---

## 7. Các phase

Mỗi phase kết thúc bằng gate: **đạt acceptance criteria + `verifier` xác nhận bằng lệnh thật** mới sang phase sau.

### Phase 0 — Nền tảng (2–3 ngày)

- Khởi tạo Next.js + TypeScript, Tailwind, Prisma, PostgreSQL (Docker compose cho dev), ESLint, Prettier, Vitest.
- `env.ts` validate biến môi trường bằng Zod; `.env.example`.
- Tạo `CLAUDE.md`, chạy `bootstrap-project.py` để sinh `.claude/PROJECT.md`.
- Seed `subjects`, `topics` mẫu.
- **Acceptance:** `npm run build`, `npm test`, `npm run lint` chạy xanh; `prisma migrate` tạo được schema.
- **Cần duyệt trước:** chọn stack ở mục 2 (đổi framework là thay đổi kiến trúc).

### Phase 1 — Auth và upload

- Đăng nhập; upload PDF/DOCX/JPG/PNG; giới hạn kích thước và MIME type; kiểm tra magic bytes; tính `sha256` chống trùng.
- Lưu file qua interface `storage`; tạo `documents` + `jobs(type='extract')`.
- Trang danh sách tài liệu với trạng thái và lỗi.
- **Acceptance:** upload 4 loại file, file sai loại bị từ chối, file trùng bị báo.

### Phase 2 — Trích xuất và tách câu hỏi

- `extraction/pdf.ts`: lấy text PDF có lớp chữ; phát hiện trang không có text → chuyển OCR.
- `extraction/ocr.ts`: Tesseract `vie+eng`; lưu `confidence` theo trang.
- `extraction/docx.ts`: mammoth.
- `parsing/`: gửi text đã trích đến DeepSeek với prompt cấu trúc JSON; **validate bằng Zod**; câu không parse được vào `review_status='pending'`.
- Màn hình **review**: sửa câu hỏi và đáp án trước khi duyệt.
- **Acceptance:** bộ fixture (PDF text, PDF scan, ảnh, DOCX) cho tỉ lệ câu đúng ≥ ngưỡng đã thống nhất (đặt ngưỡng cụ thể khi có fixture thật); không có câu nào vào `approved` khi chưa qua review.
- **Rủi ro:** chất lượng OCR tiếng Việt và công thức toán. Cần thử nghiệm sớm, trước khi xây parser phức tạp.

### Phase 3 — Luyện thi và chấm điểm

- Tạo `attempts` từ đề đã duyệt (theo môn, chủ đề, hoặc đề đầy đủ).
- Làm bài: lưu đáp án từng câu, đo `time_spent_s`, nộp bài.
- Chấm đúng/sai trong `server/practice/` (hàm thuần, có unit test), xử lý từng loại câu.
- **Acceptance:** test chấm điểm phủ mcq, đúng/sai nhiều ý, đáp án ngắn; đáp án rỗng không tính là đúng.

### Phase 4 — AI DeepSeek: giải thích và phân tích

- `server/ai/`: client DeepSeek (timeout, retry giới hạn, validate response bằng Zod).
- Giải thích đáp án theo câu, cache theo `(question, model, prompt_version)`.
- Báo cáo yếu điểm: gửi **số liệu tổng hợp** (không gửi toàn bộ dữ liệu cá nhân) → JSON `weak_topics` + khuyến nghị; lưu vào `ai_reports`.
- Gắn nhãn `ai_generated`; đáp án AI không ghi đè đáp án `official`.
- **Acceptance:** AI lỗi hoặc timeout thì trang vẫn hiện số liệu, có thông báo lỗi rõ ràng (không hiện "thành công" giả).

### Phase 5 — Dashboard

- Tỉ lệ đúng/sai tổng; theo môn; theo phần/chủ đề (bảng + biểu đồ cột); xu hướng theo tuần.
- Bộ lọc theo khoảng thời gian.
- Trạng thái loading, error, empty cho mọi widget.
- **Acceptance:** số trên dashboard khớp với truy vấn SQL đối chiếu trên cùng dữ liệu seed; kiểm tra ở desktop và phone (không cuộn ngang).

### Phase 6 — Cào đề

- `scrape_sources` là registry; **mỗi nguồn một adapter** (`scraping/adapters/<nguon>.ts`).
- Kiểm tra `robots.txt` trước khi chạy; rate limit; user-agent chung chung, không định danh cá nhân.
- Kết quả vào `questions` với `origin='scrape'`, `review_status='pending'`; màn hình hàng đợi duyệt.
- Đáp án cào được ghi `answer_keys.source='scraped'`, không tự `verified`.
- **Acceptance:** chạy được một nguồn đã được duyệt `robots`; nguồn không cho phép bị từ chối và ghi log.
- **Cần quyết định trước:** danh sách nguồn cụ thể và điều khoản của từng nguồn (xem `docs/data-sources.md`).

### Phase 7 — Hoàn thiện và triển khai

- Bảo mật: rà soát input, rate limit đăng nhập, không lộ API key ở client bundle (kiểm tra bằng build output), security headers.
- Sao lưu DB định kỳ; `.env` không vào git.
- E2E Playwright cho luồng chính; tài liệu vận hành trong README.
- Deploy (chốt 2026-12-05): Render Web Service free (vùng Singapore), Neon Postgres free, Cloudflare R2 cho file đề. Gói free của Render không có Background Worker, nên worker chạy chung service với web qua `scripts/start-render.mjs`; web ngủ thì worker cũng dừng, job còn dở chạy tiếp khi web thức. Cách deploy: `README.md`.
- **Acceptance:** e2e luồng chính xanh; không secret trong bundle; có kế hoạch backup đã thử restore.

---

## 8. Câu hỏi cần bạn trả lời trước Phase 0

1. Chỉ dùng cho một mình bạn, hay có nhiều tài khoản?
2. Hosting: chạy trên máy cá nhân (Docker) hay deploy lên internet?
3. Các môn ưu tiên ở MVP (gợi ý: Toán, Văn, Anh trước)?
4. Có sẵn tài liệu mẫu (vài đề PDF/ảnh) để làm fixture thử OCR không?
5. Chấp nhận dùng Tesseract miễn phí trước, hay ngân sách cho Google Document AI?

## 9. Thứ tự làm ngay sau khi duyệt

1. Lưu kế hoạch này và các quyết định vào `docs/adr/`.
2. Phase 0 (nền tảng), gate bằng `verifier`.
3. Thử OCR trên 3–5 tài liệu mẫu trước khi viết parser (giảm rủi ro lớn nhất sớm).
