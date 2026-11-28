# PROJECT — thpt-review

> Tự sinh bởi `~/.claude/bin/bootstrap-project.py` lúc 2026-11-28 22:52.
> Đây là **sự thật máy dò được**, không phải quy ước chủ quan. Sửa tay phần cuối nếu repo có luật riêng.

## Đường dẫn

`/Users/thanletrongkhanh/AI EXAM`

## Ngôn ngữ (theo số file)

TypeScript (33), JavaScript (1), SQL (1)

## Git

- Branch hiện tại: `feature/phase-0-foundation`
- File thay đổi chưa commit: 17

## Node / JS

- Package manager: `npm`
- Thư viện nhận diện: ESLint, Next.js, Prettier, Prisma, React, Tailwind CSS, TypeScript, Vitest

## Lệnh chạy (đã dò)

```bash
npm run dev    # dev
npm run build    # build
npm run test    # test
npm run lint    # lint
npm run typecheck    # typecheck
npm run format    # format
```

Không có lệnh nào ở trên thì **đừng bịa**: kiểm tra manifest trước khi chạy.

## Convention / tooling

tsconfig, ESLint flat, TS strict

## Vùng không sửa tay

- `.next/`
- `src/generated/` (Prisma Client, sinh bằng `npm run db:generate`)
- `migrations (generated)`
- `*.generated.* (generated)`
- `*.min.js (generated)`

## Nguồn chân lý của repo

- `CLAUDE.md`
- `README.md`

## Bối cảnh riêng của repo

- Mục tiêu: web ôn luyện THPT 2027, một người dùng, môn ưu tiên ở MVP là Tiếng Anh. Chi tiết: `docs/PLAN.md`.
- Hosting miễn phí (Vercel). DeepSeek do chủ dự án trả tiền nên hạn chế số lần gọi.
- Quy tắc riêng: `CLAUDE.md` ở gốc repo.
