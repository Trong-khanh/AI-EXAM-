import { describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { UploadError, saveDocument } from "@/server/documents/save-document";
import { createTestUser } from "./helpers";

// Kiểm tra ràng buộc unique (user_id, sha256) thật trong PostgreSQL, không phải mock.
describe("saveDocument trên DB thật", () => {
  it("lưu tài liệu và tạo job extract trong cùng transaction", async () => {
    const userId = await createTestUser();
    const storage = { put: vi.fn(async () => {}) };
    const data = Buffer.from(`%PDF-1.4 ${userId} lần đầu`);

    const doc = await saveDocument(
      { userId, filename: "de.pdf", data, kind: "exam" },
      { storage },
    );

    const row = await prisma.document.findUniqueOrThrow({
      where: { id: doc.id },
    });
    expect(row.status).toBe("uploaded");
    expect(storage.put).toHaveBeenCalledTimes(1);
    const jobs = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*)::bigint AS n FROM jobs
      WHERE type = 'extract' AND payload->>'documentId' = ${doc.id}
    `;
    expect(Number(jobs[0].n)).toBe(1);
  });

  it("tải lại cùng nội dung thì báo 409 kèm id bản cũ và không tạo bản ghi thứ hai", async () => {
    const userId = await createTestUser();
    const storage = { put: vi.fn(async () => {}) };
    const data = Buffer.from(`%PDF-1.4 ${userId} trùng`);
    const first = await saveDocument(
      { userId, filename: "de.pdf", data, kind: "exam" },
      { storage },
    );

    const err = await saveDocument(
      { userId, filename: "de-copy.pdf", data, kind: "exam" },
      { storage },
    ).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(UploadError);
    expect(err).toMatchObject({ status: 409, documentId: first.id });
    const count = await prisma.document.count({ where: { userId } });
    expect(count).toBe(1);
  });
});
