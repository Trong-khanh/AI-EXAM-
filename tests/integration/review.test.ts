import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import {
  InvalidPatchError,
  NotFoundError,
  listDocumentQuestions,
  updateQuestion,
} from "@/server/review/questions";
import {
  createTestDocument,
  createTestUser,
  englishSubjectId,
} from "./helpers";

async function createMcq(docId: string) {
  return prisma.question.create({
    data: {
      subjectId: await englishSubjectId(),
      documentId: docId,
      questionType: "mcq",
      stem: "Choose the best word.",
      options: [
        { label: "A", text: "has" },
        { label: "B", text: "had" },
      ],
      origin: "upload",
      reviewStatus: "pending",
      answerKeys: {
        create: { source: "official", correctOption: "A", verified: false },
      },
    },
    select: { id: true },
  });
}

async function enrichJobCount(docId: string): Promise<number> {
  const rows = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM jobs WHERE type = 'enrich' AND payload->>'documentId' = ${docId}
  `;
  return Number(rows[0].n);
}

describe("review trên DB thật", () => {
  it("người khác không thấy và không sửa được câu của tài liệu", async () => {
    const owner = await createTestUser();
    const other = await createTestUser();
    const docId = await createTestDocument(owner);
    const question = await createMcq(docId);

    expect(await listDocumentQuestions(other, docId)).toBeNull();
    await expect(
      updateQuestion(other, question.id, { stem: "Sửa trộm" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    const row = await prisma.question.findUniqueOrThrow({
      where: { id: question.id },
    });
    expect(row.stem).toBe("Choose the best word.");
  });

  it("duyệt xác nhận đáp án; hoàn tác về pending đưa đáp án về chưa xác nhận", async () => {
    const owner = await createTestUser();
    const docId = await createTestDocument(owner);
    const question = await createMcq(docId);

    const approved = await updateQuestion(owner, question.id, {
      reviewStatus: "approved",
    });
    expect(approved.reviewStatus).toBe("approved");
    expect(approved.answer).toEqual({ value: "A", source: "official" });

    const reverted = await updateQuestion(owner, question.id, {
      reviewStatus: "pending",
    });
    expect(reverted.reviewStatus).toBe("pending");
    expect(reverted.answer).toEqual({ value: "A", source: "official" });
  });

  it("đổi đáp án giữ đúng một đáp án chính thức và viết hoa chữ cái", async () => {
    const owner = await createTestUser();
    const docId = await createTestDocument(owner);
    const question = await createMcq(docId);

    const updated = await updateQuestion(owner, question.id, { answer: "b" });
    expect(updated.answer).toEqual({ value: "B", source: "official" });
    const keys = await prisma.answerKey.count({
      where: { questionId: question.id },
    });
    expect(keys).toBe(1);
  });

  it("không cho trắc nghiệm còn dưới 2 lựa chọn, kể cả khi đang duyệt", async () => {
    const owner = await createTestUser();
    const docId = await createTestDocument(owner);
    const question = await createMcq(docId);

    await expect(
      updateQuestion(owner, question.id, {
        options: [{ label: "A", text: "has" }],
        reviewStatus: "approved",
      }),
    ).rejects.toBeInstanceOf(InvalidPatchError);
    const row = await prisma.question.findUniqueOrThrow({
      where: { id: question.id },
    });
    expect(row.reviewStatus).toBe("pending");
  });

  it("bấm 'Câu này đúng' không biến đáp án AI thành đáp án của đề", async () => {
    const owner = await createTestUser();
    const docId = await createTestDocument(owner, { status: "ready" });
    const question = await createMcq(docId);
    await prisma.answerKey.deleteMany({ where: { questionId: question.id } });
    await prisma.answerKey.create({
      data: { questionId: question.id, source: "ai", correctOption: "B" },
    });

    // Màn hình gửi kèm đáp án đang hiển thị (đáp án AI) và nội dung không đổi.
    const updated = await updateQuestion(owner, question.id, {
      stem: "Choose the best word.",
      answer: "b",
      reviewStatus: "approved",
    });
    expect(updated.answer).toEqual({ value: "B", source: "ai" });
    expect(
      await prisma.answerKey.count({
        where: { questionId: question.id, source: "official" },
      }),
    ).toBe(0);
    expect(await enrichJobCount(docId)).toBe(0);
  });

  it("sửa nội dung hoặc đưa câu bị loại trở lại đề thì xoá lời giải AI cũ và xếp đúng một job giải lại", async () => {
    const owner = await createTestUser();
    const docId = await createTestDocument(owner, { status: "ready" });
    const edited = await createMcq(docId);
    const rejected = await createMcq(docId);
    await prisma.question.update({
      where: { id: rejected.id },
      data: { reviewStatus: "rejected" },
    });
    await prisma.aiExplanation.create({
      data: {
        questionId: edited.id,
        model: "m",
        promptVersion: "v",
        bodyMd: "{}",
      },
    });
    await prisma.answerKey.create({
      data: { questionId: edited.id, source: "ai", correctOption: "B" },
    });

    await updateQuestion(owner, edited.id, { stem: "Nội dung đã sửa." });
    await updateQuestion(owner, rejected.id, { reviewStatus: "approved" });

    expect(
      await prisma.aiExplanation.count({ where: { questionId: edited.id } }),
    ).toBe(0);
    expect(
      await prisma.answerKey.count({
        where: { questionId: edited.id, source: "ai" },
      }),
    ).toBe(0);
    expect(await enrichJobCount(docId)).toBe(1);
  });
});
