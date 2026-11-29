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
    expect(approved.answer).toEqual({ value: "A", verified: true });

    const reverted = await updateQuestion(owner, question.id, {
      reviewStatus: "pending",
    });
    expect(reverted.reviewStatus).toBe("pending");
    expect(reverted.answer).toEqual({ value: "A", verified: false });
  });

  it("đổi đáp án giữ đúng một đáp án chính thức và viết hoa chữ cái", async () => {
    const owner = await createTestUser();
    const docId = await createTestDocument(owner);
    const question = await createMcq(docId);

    const updated = await updateQuestion(owner, question.id, { answer: "b" });
    expect(updated.answer).toEqual({ value: "B", verified: false });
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
});
