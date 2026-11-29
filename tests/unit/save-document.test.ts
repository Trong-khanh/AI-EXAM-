import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_UPLOAD_BYTES } from "@/server/documents/file-types";
import { createLocalStorage } from "@/server/storage/local-storage";

const prismaMock = vi.hoisted(() => ({
  document: { findUnique: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: prismaMock }));

// Module này import Prisma client (cần DATABASE_URL lúc import). Các nhánh test ở đây
// dừng trước khi chạm DB nên chỉ cần một URL giả đúng định dạng.
let saveDocument: typeof import("@/server/documents/save-document").saveDocument;
let UploadError: typeof import("@/server/documents/save-document").UploadError;

beforeAll(async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://user@localhost:5432/unused");
  vi.stubEnv("SESSION_SECRET", "s".repeat(32));
  ({ saveDocument, UploadError } =
    await import("@/server/documents/save-document"));
});

const USER_ID = "3f8b2c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const fakeStorage = () => ({ put: vi.fn(async () => {}) });

describe("saveDocument: kiểm tra trước khi ghi", () => {
  it("từ chối file rỗng (400) và không ghi storage", async () => {
    const storage = fakeStorage();
    await expect(
      saveDocument(
        {
          userId: USER_ID,
          filename: "a.pdf",
          data: Buffer.alloc(0),
          kind: "exam",
        },
        { storage },
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(storage.put).not.toHaveBeenCalled();
  });

  it("từ chối file vượt giới hạn (413)", async () => {
    const storage = fakeStorage();
    const big = Buffer.alloc(MAX_UPLOAD_BYTES + 1, 0x25);
    await expect(
      saveDocument(
        { userId: USER_ID, filename: "a.pdf", data: big, kind: "exam" },
        { storage },
      ),
    ).rejects.toMatchObject({ status: 413 });
    expect(storage.put).not.toHaveBeenCalled();
  });

  it("từ chối định dạng không hỗ trợ (415)", async () => {
    const storage = fakeStorage();
    await expect(
      saveDocument(
        {
          userId: USER_ID,
          filename: "a.txt",
          data: Buffer.from("hello"),
          kind: "exam",
        },
        { storage },
      ),
    ).rejects.toBeInstanceOf(UploadError);
    expect(storage.put).not.toHaveBeenCalled();
  });
});

describe("saveDocument: file trùng", () => {
  const PDF = Buffer.from("%PDF-1.7\nnội dung đề");
  const duplicateKey = {
    where: {
      userId_sha256: { userId: USER_ID, sha256: expect.any(String) },
    },
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("báo 409 kèm id tài liệu cũ khi cùng sha256 đã có, không ghi storage hay DB", async () => {
    prismaMock.document.findUnique.mockResolvedValueOnce({ id: "doc-cu" });
    const storage = fakeStorage();
    await expect(
      saveDocument(
        { userId: USER_ID, filename: "de.pdf", data: PDF, kind: "exam" },
        { storage },
      ),
    ).rejects.toMatchObject({ status: 409, documentId: "doc-cu" });
    expect(prismaMock.document.findUnique).toHaveBeenCalledWith(
      expect.objectContaining(duplicateKey),
    );
    expect(storage.put).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("hai lần upload đua nhau: lần ghi DB bị P2002 thì trả 409 với id bản đã lưu", async () => {
    prismaMock.document.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "doc-dua" });
    prismaMock.$transaction.mockRejectedValueOnce(
      Object.assign(new Error("Unique constraint failed"), { code: "P2002" }),
    );
    const storage = fakeStorage();
    await expect(
      saveDocument(
        { userId: USER_ID, filename: "de.pdf", data: PDF, kind: "exam" },
        { storage },
      ),
    ).rejects.toMatchObject({ status: 409, documentId: "doc-dua" });
    expect(storage.put).toHaveBeenCalledTimes(1);
  });

  it("lỗi DB khác P2002 được ném lại, không bị đổi thành 409", async () => {
    prismaMock.document.findUnique.mockResolvedValueOnce(null);
    prismaMock.$transaction.mockRejectedValueOnce(new Error("db down"));
    const promise = saveDocument(
      { userId: USER_ID, filename: "de.pdf", data: PDF, kind: "exam" },
      { storage: fakeStorage() },
    );
    await expect(promise).rejects.toThrow("db down");
    await expect(promise).rejects.not.toBeInstanceOf(UploadError);
  });
});

describe("createLocalStorage: khóa lưu trữ", () => {
  it("từ chối khóa có path traversal", async () => {
    const storage = createLocalStorage("/tmp/unused-storage");
    await expect(
      storage.put("../../etc/passwd", Buffer.from("x")),
    ).rejects.toThrow("không hợp lệ");
  });
});
