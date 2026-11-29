import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import {
  LEASE_MINUTES,
  MAX_ATTEMPTS,
  claimNextJob,
  completeJob,
  failJob,
} from "@/server/jobs/queue";

// Thời gian tính bằng SQL (now() ± interval) để cùng đồng hồ với claimNextJob;
// truyền Date từ JS qua Prisma bị lệch múi giờ.
async function insertJob(data: {
  status?: "queued" | "running";
  runAfterOffsetSec?: number;
  lockedAgoSec?: number;
  attempts?: number;
}): Promise<bigint> {
  const rows = await prisma.$queryRaw<{ id: bigint }[]>`
    INSERT INTO jobs (type, payload, status, run_after, attempts)
    VALUES (
      'it-test', '{}'::jsonb, ${data.status ?? "queued"}::"JobStatus",
      now() + make_interval(secs => ${data.runAfterOffsetSec ?? -86400}),
      ${data.attempts ?? 0}
    )
    RETURNING id
  `;
  const id = rows[0].id;
  if (data.lockedAgoSec !== undefined) {
    await prisma.$executeRaw`
      UPDATE jobs SET locked_at = now() - make_interval(secs => ${data.lockedAgoSec})
      WHERE id = ${id}
    `;
  }
  return id;
}

async function jobRow(id: bigint) {
  const rows = await prisma.$queryRaw<
    {
      status: string;
      locked_at: Date | null;
      attempts: number;
      last_error: string | null;
      run_in_future: boolean;
    }[]
  >`
    SELECT status::text, locked_at, attempts, last_error,
           run_after > now() AS run_in_future
    FROM jobs WHERE id = ${id}
  `;
  return rows[0];
}

afterEach(async () => {
  await prisma.job.deleteMany({ where: { type: "it-test" } });
});

describe("claimNextJob", () => {
  it("nhận job, đánh dấu running kèm locked_at và tăng attempts; complete đưa về done", async () => {
    const id = await insertJob({});
    const claimed = await claimNextJob();
    expect(claimed?.id).toBe(id);
    expect(claimed?.attempts).toBe(1);

    const running = await jobRow(id);
    expect(running.status).toBe("running");
    expect(running.locked_at).not.toBeNull();

    await completeJob(id);
    const done = await jobRow(id);
    expect(done.status).toBe("done");
    expect(done.locked_at).toBeNull();
  });

  it("hai worker nhận đồng thời thì mỗi job chỉ về một bên", async () => {
    const first = await insertJob({});
    const second = await insertJob({});
    const [a, b] = await Promise.all([claimNextJob(), claimNextJob()]);
    const ids = [a?.id, b?.id].map(String).sort();
    expect(ids).toEqual([first, second].map(String).sort());
  });

  it("bỏ qua job có run_after ở tương lai", async () => {
    await insertJob({ runAfterOffsetSec: 3600 });
    expect(await claimNextJob()).toBeNull();
  });

  it("nhận lại job running đã quá lease (worker cũ đã chết)", async () => {
    const id = await insertJob({
      status: "running",
      lockedAgoSec: (LEASE_MINUTES + 1) * 60,
      attempts: 1,
    });
    const claimed = await claimNextJob();
    expect(claimed?.id).toBe(id);
    expect(claimed?.attempts).toBe(2);
  });

  it("không nhận lại job running còn trong lease", async () => {
    await insertJob({ status: "running", lockedAgoSec: 0, attempts: 1 });
    expect(await claimNextJob()).toBeNull();
  });
});

describe("failJob", () => {
  it("lỗi tạm thời còn lượt thì đưa về queued, lùi run_after và giữ lỗi", async () => {
    const id = await insertJob({
      status: "running",
      lockedAgoSec: 0,
      attempts: 1,
    });
    const outcome = await failJob({ id, attempts: 1 }, "mạng lỗi");
    expect(outcome).toBe("retry");

    const row = await jobRow(id);
    expect(row.status).toBe("queued");
    expect(row.run_in_future).toBe(true);
    expect(row.last_error).toBe("mạng lỗi");
  });

  it("hết lượt thử thì chuyển sang failed", async () => {
    const id = await insertJob({
      status: "running",
      lockedAgoSec: 0,
      attempts: MAX_ATTEMPTS,
    });
    const outcome = await failJob({ id, attempts: MAX_ATTEMPTS }, "vẫn lỗi");
    expect(outcome).toBe("failed");
    expect((await jobRow(id)).status).toBe("failed");
  });
});
