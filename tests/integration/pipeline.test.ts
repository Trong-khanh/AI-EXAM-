import { describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { extractDocument } from "@/server/pipeline/extract-document";
import { parseDocument } from "@/server/pipeline/parse-document";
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
});

describe("parseDocument trên DB thật", () => {
  it("ghi câu pending và đáp án verified = false; chạy lại không gọi AI và không tạo câu trùng", async () => {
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

    const valid = questions[0];
    expect(valid.reviewStatus).toBe("pending");
    expect(valid.subjectId).toBe(await englishSubjectId());
    expect(valid.answerKeys[0]).toMatchObject({
      correctOption: "B",
      source: "official",
      verified: false,
    });

    const invalid = questions[1];
    expect(invalid.questionType).toBe("short_answer");
    expect(invalid.reviewStatus).toBe("pending");
    expect(invalid.answerKeys).toHaveLength(0);

    const doc = await prisma.document.findUniqueOrThrow({
      where: { id: docId },
    });
    expect(doc.status).toBe("ready");
  });
});
