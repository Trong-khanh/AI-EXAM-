import { prisma } from "@/lib/db";

export const MAX_ATTEMPTS = 3;
// Job đang chạy quá lâu được coi là worker đã chết và được nhận lại. Phải đủ dài để một trang OCR chậm không bị nhận trùng.
export const LEASE_MINUTES = 10;

export type ClaimedJob = {
  id: bigint;
  type: string;
  payload: unknown;
  attempts: number;
};

// FOR UPDATE SKIP LOCKED để nhiều worker không nhận cùng một job.
export async function claimNextJob(): Promise<ClaimedJob | null> {
  const rows = await prisma.$queryRaw<ClaimedJob[]>`
    UPDATE jobs
    SET status = 'running', locked_at = now(), attempts = attempts + 1
    WHERE id = (
      SELECT id FROM jobs
      WHERE (status = 'queued' AND run_after <= now())
         OR (status = 'running' AND locked_at < now() - make_interval(mins => ${LEASE_MINUTES}))
      ORDER BY run_after
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, type, payload, attempts
  `;
  return rows[0] ?? null;
}

export async function completeJob(id: bigint): Promise<void> {
  await prisma.job.update({
    where: { id },
    data: { status: "done", lockedAt: null, lastError: null },
  });
}

// Lỗi tạm thời được thử lại với backoff tăng dần; hết lượt thì job thành failed.
export async function failJob(
  job: Pick<ClaimedJob, "id" | "attempts">,
  message: string,
  { permanent = false }: { permanent?: boolean } = {},
): Promise<"retry" | "failed"> {
  const exhausted = permanent || job.attempts >= MAX_ATTEMPTS;
  if (exhausted) {
    await prisma.job.update({
      where: { id: job.id },
      data: { status: "failed", lockedAt: null, lastError: message },
    });
  } else {
    // Tính run_after bằng đồng hồ của DB: truyền Date từ JS qua Prisma bị hiểu theo múi giờ của phiên, lệch nhiều giờ.
    const delaySeconds = Math.round(retryDelayMs(job.attempts) / 1000);
    await prisma.$executeRaw`
      UPDATE jobs
      SET status = 'queued', locked_at = NULL, last_error = ${message},
          run_after = now() + make_interval(secs => ${delaySeconds})
      WHERE id = ${job.id}
    `;
  }
  return exhausted ? "failed" : "retry";
}

// Hết hạn mức AI trong ngày: trả job về hàng đợi tới 0 giờ hôm sau (giờ Việt Nam), không tính là một lần thử.
export async function deferJobUntilTomorrow(id: bigint): Promise<void> {
  await prisma.$executeRaw`
    UPDATE jobs
    SET status = 'queued', locked_at = NULL, attempts = greatest(attempts - 1, 0),
        run_after = (date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') + interval '1 day')
                    AT TIME ZONE 'Asia/Ho_Chi_Minh'
    WHERE id = ${id}
  `;
}

export function retryDelayMs(attempts: number): number {
  return Math.min(attempts, 5) * 30_000;
}

export async function enqueueJob(
  tx: Pick<typeof prisma, "job">,
  type: string,
  payload: Record<string, string>,
): Promise<void> {
  await tx.job.create({ data: { type, payload } });
}
