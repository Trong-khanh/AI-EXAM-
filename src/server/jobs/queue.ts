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
  await prisma.job.update({
    where: { id: job.id },
    data: exhausted
      ? { status: "failed", lockedAt: null, lastError: message }
      : {
          status: "queued",
          lockedAt: null,
          lastError: message,
          runAfter: new Date(Date.now() + retryDelayMs(job.attempts)),
        },
  });
  return exhausted ? "failed" : "retry";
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
