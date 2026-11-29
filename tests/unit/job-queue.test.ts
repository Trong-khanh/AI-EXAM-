import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  job: { update: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ prisma: prismaMock }));

const { MAX_ATTEMPTS, failJob, retryDelayMs } =
  await import("@/server/jobs/queue");
const { PermanentJobError } = await import("@/server/jobs/errors");

beforeEach(() => {
  vi.resetAllMocks();
  prismaMock.job.update.mockResolvedValue({});
});

describe("failJob", () => {
  it("lỗi tạm thời còn lượt thì đưa về queued với run_after lùi lại", async () => {
    const outcome = await failJob({ id: BigInt(7), attempts: 1 }, "mạng lỗi");
    expect(outcome).toBe("retry");
    const data = prismaMock.job.update.mock.calls[0][0].data;
    expect(data.status).toBe("queued");
    expect(data.lastError).toBe("mạng lỗi");
    expect(data.runAfter.getTime()).toBeGreaterThan(Date.now());
  });

  it("hết số lần thử thì đánh dấu failed và giữ lỗi cuối", async () => {
    const outcome = await failJob(
      { id: BigInt(7), attempts: MAX_ATTEMPTS },
      "vẫn lỗi",
    );
    expect(outcome).toBe("failed");
    expect(prismaMock.job.update).toHaveBeenCalledWith({
      where: { id: BigInt(7) },
      data: { status: "failed", lockedAt: null, lastError: "vẫn lỗi" },
    });
  });

  it("lỗi vĩnh viễn failed ngay dù còn lượt", async () => {
    const outcome = await failJob({ id: BigInt(7), attempts: 1 }, "thiếu key", {
      permanent: true,
    });
    expect(outcome).toBe("failed");
  });
});

describe("retryDelayMs", () => {
  it("tăng dần rồi chặn trần, không bao giờ âm hay quá lớn", () => {
    expect(retryDelayMs(1)).toBe(30_000);
    expect(retryDelayMs(2)).toBe(60_000);
    expect(retryDelayMs(50)).toBe(150_000);
  });
});

describe("PermanentJobError", () => {
  it("là một Error để worker phân biệt được với lỗi tạm thời", () => {
    expect(new PermanentJobError("x")).toBeInstanceOf(Error);
  });
});
