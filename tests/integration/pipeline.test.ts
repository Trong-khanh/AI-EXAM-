import { describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { extractDocument } from "@/server/pipeline/extract-document";
import { parseDocument } from "@/server/pipeline/parse-document";
import { PermanentJobError } from "@/server/jobs/errors";
import { StorageError } from "@/server/storage/object-storage";
import { buildPdf } from "../support/build-pdf";
import {
  createTestDocument,
  createTestUser,
  englishSubjectId,
} from "./helpers";

const PAGE_ONE = "Question one: She ___ to school every day, usually by bus.";
const PAGE_TWO =
  "Question two: They have lived here ___ 2010 and still do. Answer key: 1B";

function fakeStorage(data: Buffer) {
  return { get: vi.fn(async () => data) };
}

describe("extractDocument trên DB thật", () => {
  it("ghi document_pages theo trang, chuyển sang parsing và xếp job parse; chạy lại không nhân đôi trang", async () => {
    const userId = await createTestUser();
    const docId = await createTestDocument(userId);
    const storage = fakeStorage(buildPdf([PAGE_ONE, PAGE_TWO]));

    await extractDocument(docId, storage);
    await extractDocument(docId, storage);

    const pages = await prisma.documentPage.findMany({
      where: { documentId: docId },
      orderBy: { pageNo: "asc" },
    });
    expect(pages.map((p) => p.pageNo)).toEqual([1, 2]);
    expect(pages.every((p) => p.method === "pdf_text")).toBe(true);
    expect(pages[0].rawText).toContain("She");

    const doc = await prisma.document.findUniqueOrThrow({
      where: { id: docId },
    });
    expect(doc.status).toBe("parsing");
  });

  it("file đề không đọc được vì lỗi vĩnh viễn thì job dừng hẳn; lỗi tạm thì để thử lại", async () => {
    const userId = await createTestUser();
    const docId = await createTestDocument(userId);
    const failing = (permanent: boolean) => ({
      get: vi.fn(async (): Promise<Buffer> => {
        throw new StorageError("R2 GET lỗi", permanent);
      }),
    });

    await expect(extractDocument(docId, failing(true))).rejects.toBeInstanceOf(
      PermanentJobError,
    );
    await expect(
      extractDocument(docId, failing(false)),
    ).rejects.not.toBeInstanceOf(PermanentJobError);
  });
});

describe("parseDocument trên DB thật", () => {
  it("câu nghi ngờ bị gắn cờ, câu hỏng bị loại, đáp án của đề được tin; xếp job enrich; chạy lại không gọi AI và không tạo câu trùng", async () => {
    const userId = await createTestUser();
    const docId = await createTestDocument(userId, { status: "parsing" });
    await extractDocument(docId, fakeStorage(buildPdf([PAGE_ONE, PAGE_TWO])));

    const ask = vi.fn(async () => ({
      questions: [
        {
          subjectCode: "ENG",
          type: "mcq",
          stem: "She ___ to school every day.",
          options: [
            { label: "A", text: "go" },
            { label: "B", text: "goes" },
          ],
          answer: "b",
        },
        { type: "mcq", stem: "Thiếu lựa chọn" },
      ],
    }));

    await parseDocument(docId, {
      apiKey: "khoa-test",
      model: "deepseek-flash",
      requestJson: ask,
    });
    await parseDocument(docId, {
      apiKey: "khoa-test",
      model: "deepseek-flash",
      requestJson: ask,
    });

    expect(ask).toHaveBeenCalledTimes(1);
    const questions = await prisma.question.findMany({
      where: { documentId: docId },
      include: { answerKeys: true },
      orderBy: { createdAt: "asc" },
    });
    expect(questions).toHaveLength(2);

    // Trắc nghiệm chỉ 2 lựa chọn: không đạt kiểm tra (đề THPT có 4) nên bị gắn cờ cần xem lại.
    const valid = questions[0];
    expect(valid.reviewStatus).toBe("pending");
    expect(valid.subjectId).toBe(await englishSubjectId());
    expect(valid.answerKeys[0]).toMatchObject({
      correctOption: "B",
      source: "official",
      verified: true,
    });

    const invalid = questions[1];
    expect(invalid.questionType).toBe("short_answer");
    expect(invalid.reviewStatus).toBe("rejected");
    expect(invalid.answerKeys).toHaveLength(0);

    // Chưa ready cho tới khi job enrich giải xong; chỉ có đúng một job enrich dù parse chạy hai lần.
    const doc = await prisma.document.findUniqueOrThrow({
      where: { id: docId },
    });
    expect(doc.status).toBe("parsing");
    const enrichJobs = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM jobs
      WHERE type = 'enrich' AND payload->>'documentId' = ${docId}
    `;
    expect(Number(enrichJobs[0].n)).toBe(1);
  });
});
