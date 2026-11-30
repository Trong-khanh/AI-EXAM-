import { prisma } from "@/lib/db";

// Loại job gọi DeepSeek. Đếm lượt gọi qua bảng jobs để khỏi thêm bảng mới: mỗi job enrich gọi AI đúng một lần,
// mỗi job parse gọi một lần với đề thông thường (đề rất dài có thể nhiều hơn). Lượt thử lại sau lỗi tạm thời
// và job bị hoãn từ hôm trước không được đếm, nên đây là cận dưới của số lần gọi thật.
export const AI_JOB_TYPES = ["parse", "enrich"] as const;

export async function aiCallsToday(): Promise<number> {
  const rows = await prisma.$queryRaw<{ calls: bigint }[]>`
    SELECT count(*) AS calls
    FROM jobs
    WHERE type = ANY(${[...AI_JOB_TYPES]}::text[])
      AND created_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
  `;
  return Number(rows[0]?.calls ?? 0);
}
