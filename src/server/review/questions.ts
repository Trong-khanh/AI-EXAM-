import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { parsedQuestionSchema } from "@/server/parsing/normalize";
import { z } from "zod";
import { enqueueEnrichOnce } from "@/server/pipeline/enrich-document";
import { pickAnswerKey } from "@/server/practice/attempts";

export type ReviewQuestion = {
  id: string;
  subjectId: number;
  questionType: "mcq" | "true_false_group" | "short_answer";
  stem: string;
  options: { label: string; text: string }[] | null;
  reviewStatus: "pending" | "approved" | "rejected";
  answer: {
    value: string;
    source: "official" | "user" | "scraped" | "ai";
  } | null;
};

const selectQuestion = {
  id: true,
  subjectId: true,
  questionType: true,
  stem: true,
  options: true,
  reviewStatus: true,
  answerKeys: {
    select: { correctOption: true, correctValue: true, source: true },
    orderBy: { id: "asc" as const },
  },
} satisfies Prisma.QuestionSelect;

type Row = Prisma.QuestionGetPayload<{ select: typeof selectQuestion }>;

function keyValue(
  key: { correctOption: string | null; correctValue: unknown } | null,
): string | null {
  return (
    key?.correctOption ??
    (typeof key?.correctValue === "object" &&
    key.correctValue !== null &&
    "text" in key.correctValue
      ? String(key.correctValue.text)
      : null)
  );
}

function toDto(row: Row): ReviewQuestion {
  const key = pickAnswerKey(row.answerKeys);
  const value = keyValue(key);
  return {
    id: row.id,
    subjectId: row.subjectId,
    questionType: row.questionType,
    stem: row.stem,
    options: row.options as ReviewQuestion["options"],
    reviewStatus: row.reviewStatus,
    answer: key && value !== null ? { value, source: key.source } : null,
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
    // Stem có thể gồm cả đoạn văn dùng chung, nên dài hơn giới hạn của một câu khi tách.
    stem: z.string().trim().min(1).max(30000).optional(),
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
    select: {
      id: true,
      questionType: true,
      options: true,
      stem: true,
      reviewStatus: true,
      documentId: true,
      answerKeys: selectQuestion.answerKeys,
    },
  });
  if (!current) throw new NotFoundError("Không tìm thấy câu hỏi.");

  // Màn hình luôn gửi kèm nội dung và đáp án đang hiển thị (có thể là đáp án AI), nên chỉ coi là "sửa"
  // khi giá trị thật sự khác. Nếu không, chỉ bấm "Câu này đúng" cũng biến đáp án AI thành đáp án của đề.
  const nextAnswer =
    patch.answer === undefined || patch.answer === null
      ? patch.answer
      : current.questionType === "mcq"
        ? patch.answer.toUpperCase()
        : patch.answer;
  const answerChanged =
    nextAnswer !== undefined &&
    nextAnswer !== keyValue(pickAnswerKey(current.answerKeys));
  const contentChanged =
    (patch.stem !== undefined && patch.stem !== current.stem) ||
    (patch.options !== undefined &&
      JSON.stringify(patch.options) !== JSON.stringify(current.options));
  const reinstated =
    current.reviewStatus === "rejected" &&
    patch.reviewStatus !== undefined &&
    patch.reviewStatus !== "rejected";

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

    if (answerChanged) {
      // Giữ đáp án in trong đề để đối chiếu; chỉ khi người dùng xoá đáp án thì đề coi như không có đáp án.
      await tx.answerKey.deleteMany({
        where: {
          questionId,
          source: nextAnswer ? "user" : { in: ["user", "official"] },
        },
      });
      if (nextAnswer) {
        await tx.answerKey.create({
          data: {
            questionId,
            // Người dùng tự nhập đáp án: được tin ngay và thắng đáp án của đề.
            source: "user",
            verified: true,
            ...(nextType === "mcq"
              ? { correctOption: nextAnswer }
              : { correctValue: { text: nextAnswer } }),
          },
        });
      }
    }

    // Lời giải và đáp án AI cũ không còn khớp câu đã sửa (hoặc câu bị loại trước đó chưa từng được giải):
    // xoá đi rồi xếp job giải lại. Đề vẫn làm được trong lúc chờ, câu này tạm thời chưa có đáp án AI.
    if (contentChanged || answerChanged || reinstated) {
      await tx.aiExplanation.deleteMany({ where: { questionId } });
      await tx.answerKey.deleteMany({ where: { questionId, source: "ai" } });
      if (current.documentId) {
        await enqueueEnrichOnce(tx, current.documentId);
      }
    }

    // Người dùng đã duyệt câu thì cũng xác nhận đáp án của câu đó; đáp án AI vẫn luôn là chưa xác nhận.
    if (patch.reviewStatus === "approved") {
      await tx.answerKey.updateMany({
        where: { questionId, source: { not: "ai" } },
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
