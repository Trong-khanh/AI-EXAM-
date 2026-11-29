// Tách khỏi queue.ts để module AI và parser dùng được mà không kéo theo Prisma/DB khi import.
// Lỗi không có ích gì khi thử lại (tài liệu rỗng, thiếu cấu hình, API key sai) nên job failed ngay.
export class PermanentJobError extends Error {}
