import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createTestUser } from "./helpers";

const MAX_DRIFT_MS = 60_000;

// Postgres trên máy đặt múi Asia/Ho_Chi_Minh, nên phiên Prisma không ở UTC thì giờ lệch 7 tiếng và các test này fail.
describe("múi giờ của phiên Prisma", () => {
  it("phiên chạy ở UTC", async () => {
    const [row] = await prisma.$queryRaw<{ tz: string }[]>`
      SELECT current_setting('TimeZone') AS tz
    `;
    expect(row.tz).toBe("UTC");
  });

  it("Date ghi qua Prisma khớp đồng hồ của DB", async () => {
    const user = await createTestUser();
    await prisma.user.update({
      where: { id: user },
      data: { createdAt: new Date() },
    });
    const [row] = await prisma.$queryRaw<{ driftMs: number }[]>`
      SELECT abs(extract(epoch FROM created_at - now()) * 1000)::float8 AS "driftMs"
      FROM users WHERE id = ${user}::uuid
    `;
    expect(row.driftMs).toBeLessThan(MAX_DRIFT_MS);
  });

  it("giờ do DB ghi, đọc qua Prisma ra đúng thời điểm", async () => {
    const [row] = await prisma.$queryRaw<{ at: Date }[]>`SELECT now() AS at`;
    expect(Math.abs(row.at.getTime() - Date.now())).toBeLessThan(MAX_DRIFT_MS);
  });
});
