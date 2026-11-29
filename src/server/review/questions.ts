import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { parsedQuestionSchema } from "@/server/parsing/normalize";
import { z } from "zod";

export type ReviewQuestion = {
  id: string;
  subjectId: number;
  questionType: "mcq" | "true_false_group" | "short_answer";
  stem: string;
  options: { label: string; text: string }[] | null;
  reviewStatus: "pending" | "approved" | "rejected";
  answer: { value: string; verified: boolean } | null;
};

const selectQuestion = {
  id: true,
  subjectId: true,
  questionType: true,
  stem: true,
  options: true,
  reviewStatus: true,
  answerKeys: {
    select: { correctOption: true, correctValue: true, verified: true },
    orderBy: { id: "asc" as const },
    take: 1,
  },
} satisfies Prisma.QuestionSelect;

type Row = Prisma.QuestionGetPayload<{ select: typeof selectQuestion }>;

function toDto(row: Row): ReviewQuestion {
  const key = row.answerKeys[0];
  const value =
    key?.correctOption ??
    (typeof key?.correctValue === "object" &&
    key.correctValue !== null &&
    "text" in key.correctValue
      ? String(key.correctValue.text)
      : null);
  return {
    id: row.id,
    subjectId: row.subjectId,
    questionType: row.questionType,
    stem: row.stem,
    options: row.options as ReviewQuestion["options"],
    reviewStatus: row.reviewStatus,
    answer: key && value !== null ? { value, verified: key.verified } : null,
  };
}

// Trả null khi tài liệu không thuộc người dùng, để không lộ sự tồn tại của tài liệu khác.
export async function listDocumentQuestions(
  userId: string,
  documentId: string,
): Promise<ReviewQuestion[] | null> {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: { id: true },
  });
  if (!doc) return null;
  const rows = await prisma.question.findMany({
    where: { documentId },
    orderBy: { createdAt: "asc" },
    select: selectQuestion,
  });
  return rows.map(toDto);
}

export const questionPatchSchema = z
  .object({
    stem: parsedQuestionSchema.shape.stem.optional(),
    subjectId: z.number().int().positive().optional(),
    options: parsedQuestionSchema.shape.options.optional(),
    answer: parsedQuestionSchema.shape.answer.optional(),
    reviewStatus: z.enum(["pending", "approved", "rejected"]).optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, {
    message: "Không có trường nào để cập nhật",
  });

export type QuestionPatch = z.infer<typeof questionPatchSchema>;

export class NotFoundError extends Error {}
export class InvalidPatchError extends Error {}

// Chỉ người dùng sở hữu tài liệu mới sửa được câu hỏi. Duyệt câu (approved) là hành động duy nhất đưa câu vào kho chính thức.
export async function updateQuestion(
  userId: string,
  questionId: string,
  patch: QuestionPatch,
): Promise<ReviewQuestion> {
  const current = await prisma.question.findFirst({
    where: { id: questionId, document: { userId } },
    select: { id: true, questionType: true, options: true },
  });
  if (!current) throw new NotFoundError("Không tìm thấy câu hỏi.");

  const nextType = current.questionType;
  const effectiveOptions =
    patch.options !== undefined
      ? patch.options
      : (current.options as { label: string; text: string }[] | null);
  if (nextType !== "mcq" && patch.options) {
    throw new InvalidPatchError("Chỉ câu trắc nghiệm mới có lựa chọn.");
  }
  // Kiểm tra trên trạng thái sau khi sửa, để không duyệt một câu trắc nghiệm còn thiếu lựa chọn.
  if (nextType === "mcq" && (effectiveOptions?.length ?? 0) < 2) {
    throw new InvalidPatchError("Câu trắc nghiệm cần ít nhất 2 lựa chọn.");
  }
  if (patch.subjectId !== undefined) {
    const subject = await prisma.subject.findUnique({
      where: { id: patch.subjectId },
      select: { id: true },
    });
    if (!subject) throw new InvalidPatchError("Môn học không tồn tại.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.question.update({
      where: { id: questionId },
      data: {
        ...(patch.stem !== undefined && { stem: patch.stem }),
        ...(patch.subjectId !== undefined && { subjectId: patch.subjectId }),
        ...(patch.options !== undefined && {
          options: patch.options ?? Prisma.JsonNull,
        }),
        ...(patch.reviewStatus !== undefined && {
          reviewStatus: patch.reviewStatus,
        }),
      },
    });

    if (patch.answer !== undefined) {
      await tx.answerKey.deleteMany({
        where: { questionId, source: "official" },
      });
      if (patch.answer !== null) {
        await tx.answerKey.create({
          data: {
            questionId,
            source: "official",
            verified: false,
            ...(nextType === "mcq"
              ? { correctOption: patch.answer.toUpperCase() }
              : { correctValue: { text: patch.answer } }),
          },
        });
      }
    }

    // Người dùng đã duyệt câu thì cũng xác nhận đáp án của câu đó.
    if (patch.reviewStatus === "approved") {
      await tx.answerKey.updateMany({
        where: { questionId },
        data: { verified: true },
      });
    }
    // Hoàn tác về chờ duyệt thì đáp án cũng quay về chưa xác nhận, để không lọt vào kho đã duyệt.
    if (patch.reviewStatus === "pending") {
      await tx.answerKey.updateMany({
        where: { questionId },
        data: { verified: false },
      });
    }
  });

  const row = await prisma.question.findUniqueOrThrow({
    where: { id: questionId },
    select: selectQuestion,
  });
  return toDto(row);
}
