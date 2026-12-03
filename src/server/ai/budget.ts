import { prisma } from "@/lib/db";

// Loại job gọi DeepSeek. Đếm lượt gọi qua bảng jobs để khỏi thêm bảng mới: mỗi job enrich và report gọi AI đúng
// một lần, mỗi job parse gọi một lần với đề thông thường (đề rất dài có thể nhiều hơn). Lượt thử lại sau lỗi tạm
// thời không được đếm, nên đây là cận dưới của số lần gọi thật.
export const AI_JOB_TYPES = ["parse", "enrich", "report"] as const;

// Job được tính vào ngày nó được phép chạy: job hoãn từ hôm trước (run_after = 0 giờ hôm nay) tính cho hôm nay,
// job vừa bị hoãn sang mai thì không còn chiếm lượt của hôm nay.
export async function aiCallsToday(): Promise<number> {
  const rows = await prisma.$queryRaw<{ calls: bigint }[]>`
    SELECT count(*) AS calls
    FROM jobs
    WHERE type = ANY(${[...AI_JOB_TYPES]}::text[])
      AND greatest(created_at, run_after) >= (date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
      AND greatest(created_at, run_after) < (date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') + interval '1 day') AT TIME ZONE 'Asia/Ho_Chi_Minh'
  `;
  return Number(rows[0]?.calls ?? 0);
}
