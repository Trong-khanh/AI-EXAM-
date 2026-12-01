import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { readUserAnswer, type UserAnswer } from "./answer-schema";
import {
  gradeAnswer,
  keyText,
  scoreAttempt,
  type AnswerKeyValue,
  type AttemptScore,
  type GradeResult,
  type QuestionType,
} from "./grade";
import {
  ENRICH_PROMPT_VERSION,
  readExplanation,
  type Explanation,
} from "@/server/ai/enrich-prompt";
import { z } from "zod";

export class NotFoundError extends Error {}
export class InvalidAttemptError extends Error {}
export class AttemptClosedError extends Error {}

export const createAttemptSchema = z
  .object({
    documentId: z.uuid().optional(),
    subjectId: z.number().int().positive().max(32_767).optional(),
  })
  .refine((v) => v.documentId !== undefined || v.subjectId !== undefined, {
    message: "Cần chọn tài liệu hoặc môn học.",
  });

export type CreateAttemptInput = z.infer<typeof createAttemptSchema>;

export const saveAnswerSchema = z.object({
  answer: z.unknown().nullable(),
  // Tổng thời gian đã làm câu này (giây), client cộng dồn qua các lần quay lại.
  // Kẹp thay vì từ chối: tab để mở qua đêm không được làm người dùng kẹt, không lưu hay nộp được.
  timeSpentS: z
    .number()
    .int()
    .min(0)
    .transform((s) => Math.min(s, 86_400)),
});

export type SaveAnswerInput = z.infer<typeof saveAnswerSchema>;

// Câu vào đề: thuộc tài liệu của chính người dùng, tài liệu đã xử lý xong (đã có đáp án và lời giải),
// và không bị loại. Câu bị gắn cờ "cần xem lại" (pending) vẫn được làm.
export const PRACTICE_QUESTION_WHERE = (userId: string) =>
  ({
    reviewStatus: { not: "rejected" },
    document: { userId, status: "ready" },
  }) satisfies Prisma.QuestionWhereInput;

export async function createAttempt(
  userId: string,
  input: CreateAttemptInput,
): Promise<{ id: string }> {
  const questions = await prisma.question.findMany({
    where: {
      ...PRACTICE_QUESTION_WHERE(userId),
      ...(input.documentId && { documentId: input.documentId }),
      ...(input.subjectId && { subjectId: input.subjectId }),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, subjectId: true, topicId: true },
  });
  if (questions.length === 0) {
    throw new InvalidAttemptError(
      "Chưa có câu hỏi để luyện. Đề có thể vẫn đang được xử lý.",
    );
  }

  const subjectIds = new Set(questions.map((q) => q.subjectId));
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.attempt.create({
      data: {
        userId,
        mode: "practice",
        subjectId: subjectIds.size === 1 ? questions[0].subjectId : null,
      },
      select: { id: true },
    });
    // Thứ tự câu trong lượt chính là thứ tự id của các dòng này.
    await tx.attemptAnswer.createMany({
      data: questions.map((q) => ({
        attemptId: attempt.id,
        questionId: q.id,
        topicId: q.topicId,
      })),
    });
    return attempt;
  });
}

export type AttemptQuestion = {
  questionId: string;
  type: QuestionType;
  stem: string;
  options: { label: string; text: string }[] | null;
  answer: UserAnswer | null;
  timeSpentS: number;
  // Chỉ có sau khi nộp bài, để không lộ đáp án khi đang làm.
  result: {
    isCorrect: boolean | null;
    points: number;
    maxPoints: number;
    correctAnswer: string | null;
    // Đáp án do AI giải (đề không có đáp án) thì giao diện phải ghi rõ.
    answerSource: AnswerSource | null;
    flagged: boolean;
    explanation: Explanation | null;
  } | null;
};

export type AttemptView = {
  id: string;
  startedAt: Date;
  submittedAt: Date | null;
  questions: AttemptQuestion[];
  score: AttemptScore | null;
};

type AnswerSource = "official" | "user" | "scraped" | "ai";

// Người dùng tự sửa thắng đáp án in trong đề (thường là sửa chỗ quét đọc nhầm); đáp án AI chỉ dùng khi không có
// nguồn nào khác.
const SOURCE_PRIORITY: AnswerSource[] = ["user", "official", "scraped", "ai"];

const answerKeysSelect = {
  orderBy: { id: "asc" as const },
  select: { correctOption: true, correctValue: true, source: true },
} satisfies Prisma.Question$answerKeysArgs;

export function pickAnswerKey<T extends { source: AnswerSource }>(
  keys: T[],
): T | null {
  for (const source of SOURCE_PRIORITY) {
    const key = keys.find((k) => k.source === source);
    if (key) return key;
  }
  return null;
}

const answerRowSelect = {
  questionId: true,
  userAnswer: true,
  isCorrect: true,
  timeSpentS: true,
  question: {
    select: {
      questionType: true,
      stem: true,
      options: true,
      topicId: true,
      reviewStatus: true,
      subject: { select: { code: true } },
      answerKeys: answerKeysSelect,
      explanations: {
        where: { promptVersion: ENRICH_PROMPT_VERSION },
        orderBy: { createdAt: "desc" as const },
        take: 1,
        select: { bodyMd: true },
      },
    },
  },
} satisfies Prisma.AttemptAnswerSelect;

type AnswerRow = Prisma.AttemptAnswerGetPayload<{
  select: typeof answerRowSelect;
}>;

function gradeRow(row: AnswerRow) {
  const type = row.question.questionType;
  const key = pickAnswerKey(row.question.answerKeys);
  const answer = readUserAnswer(type, row.userAnswer);
  return {
    answer,
    key,
    grade: gradeAnswer(type, row.question.subject.code, key, answer),
  };
}

function fromStored(isCorrect: boolean | null, live: GradeResult): GradeResult {
  if (isCorrect === null) return { ...live, isCorrect: null, points: 0 };
  if (isCorrect) return { ...live, isCorrect: true, points: live.maxPoints };
  // Điểm lẻ chỉ dùng khi chấm lại cũng ra "chưa đúng hết"; lệch nhau thì về 0 thay vì đoán.
  return {
    ...live,
    isCorrect: false,
    points: live.isCorrect === false ? live.points : 0,
  };
}

function displayKey(type: QuestionType, key: AnswerKeyValue | null) {
  if (!key) return null;
  return type === "mcq" ? (key.correctOption ?? null) : keyText(key);
}

// null khi lượt không tồn tại hoặc không thuộc người dùng, để không lộ lượt của người khác.
export async function loadAttempt(
  userId: string,
  attemptId: string,
): Promise<AttemptView | null> {
  const attempt = await prisma.attempt.findFirst({
    where: { id: attemptId, userId },
    select: {
      id: true,
      startedAt: true,
      submittedAt: true,
      score: true,
      answers: { orderBy: { id: "asc" }, select: answerRowSelect },
    },
  });
  if (!attempt) return null;

  const submitted = attempt.submittedAt !== null;
  const graded = attempt.answers.map((row) => {
    const { answer, key, grade } = gradeRow(row);
    // Bài đã nộp lấy đúng/sai đã lưu lúc nộp, để sửa đáp án về sau không đổi kết quả cũ.
    // Schema không lưu điểm từng câu, nên chỉ phần điểm lẻ của câu đúng/sai mới tính lại.
    const stored = submitted ? fromStored(row.isCorrect, grade) : grade;
    return { row, answer, key, grade: stored };
  });
  const score =
    submitted && attempt.score !== null
      ? {
          ...scoreAttempt(graded.map((g) => g.grade)),
          scoreOn10: Number(attempt.score),
        }
      : null;
  return {
    id: attempt.id,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    score,
    questions: graded.map(({ row, answer, key, grade }) => ({
      questionId: row.questionId,
      type: row.question.questionType,
      stem: row.question.stem,
      options: row.question.options as AttemptQuestion["options"],
      answer,
      timeSpentS: row.timeSpentS ?? 0,
      result: submitted
        ? {
            ...grade,
            correctAnswer: displayKey(row.question.questionType, key),
            answerSource: key?.source ?? null,
            flagged: row.question.reviewStatus === "pending",
            explanation: row.question.explanations[0]
              ? readExplanation(row.question.explanations[0].bodyMd)
              : null,
          }
        : null,
    })),
  };
}

export async function saveAnswer(
  userId: string,
  attemptId: string,
  questionId: string,
  input: SaveAnswerInput,
): Promise<void> {
  const row = await prisma.attemptAnswer.findFirst({
    where: { attemptId, questionId, attempt: { userId } },
    select: {
      id: true,
      attempt: { select: { submittedAt: true } },
      question: { select: { questionType: true, options: true } },
    },
  });
  if (!row) throw new NotFoundError("Không tìm thấy câu trong lượt làm bài.");
  if (row.attempt.submittedAt) {
    throw new AttemptClosedError("Lượt làm bài đã nộp, không sửa được.");
  }

  let answer: UserAnswer | null = null;
  if (input.answer !== null) {
    answer = readUserAnswer(row.question.questionType, input.answer);
    if (!answer) {
      throw new InvalidAttemptError("Câu trả lời không đúng dạng của câu hỏi.");
    }
    if ("option" in answer) {
      const labels = (
        (row.question.options as { label: string }[] | null) ?? []
      ).map((o) => o.label.toUpperCase());
      if (!labels.includes(answer.option.toUpperCase())) {
        throw new InvalidAttemptError("Lựa chọn không có trong câu hỏi.");
      }
    }
  }

  // Khoá chia sẻ trên dòng attempt: nếu đang nộp song song thì chờ nộp xong rồi thấy đã đóng;
  // nếu lưu trước thì nộp phải chờ lưu xong. Nhờ vậy bài đã chấm không bị đổi câu trả lời sau đó.
  await prisma.$transaction(async (tx) => {
    const open = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM attempts
      WHERE id = ${attemptId}::uuid AND submitted_at IS NULL
      FOR SHARE
    `;
    if (open.length === 0) {
      throw new AttemptClosedError("Lượt làm bài đã nộp, không sửa được.");
    }
    await tx.attemptAnswer.update({
      where: { id: row.id },
      data: {
        userAnswer: answer ?? Prisma.DbNull,
        timeSpentS: input.timeSpentS,
        answeredAt: new Date(),
      },
    });
  });
}

export async function submitAttempt(
  userId: string,
  attemptId: string,
): Promise<AttemptScore> {
  return prisma.$transaction(async (tx) => {
    // Đánh dấu nộp trước, có điều kiện, để hai lần nộp đồng thời chỉ một lần chấm.
    const closed = await tx.attempt.updateMany({
      where: { id: attemptId, userId, submittedAt: null },
      data: { submittedAt: new Date() },
    });
    if (closed.count === 0) {
      const exists = await tx.attempt.findFirst({
        where: { id: attemptId, userId },
        select: { id: true },
      });
      if (!exists) throw new NotFoundError("Không tìm thấy lượt làm bài.");
      throw new AttemptClosedError("Lượt làm bài đã được nộp.");
    }

    const rows = await tx.attemptAnswer.findMany({
      where: { attemptId },
      orderBy: { id: "asc" },
      select: { id: true, ...answerRowSelect },
    });
    const grades = rows.map((row) => gradeRow(row).grade);
    // Gom theo (đúng/sai, chủ đề) để số câu lệnh không tăng theo số câu, giữ transaction ngắn trên DB ở xa.
    const groups = new Map<
      string,
      { isCorrect: boolean | null; topicId: number | null; ids: bigint[] }
    >();
    for (const [i, row] of rows.entries()) {
      const isCorrect = grades[i].isCorrect;
      const topicId = row.question.topicId;
      const groupKey = `${isCorrect}|${topicId}`;
      const group = groups.get(groupKey) ?? { isCorrect, topicId, ids: [] };
      group.ids.push(row.id);
      groups.set(groupKey, group);
    }
    for (const group of groups.values()) {
      await tx.attemptAnswer.updateMany({
        where: { id: { in: group.ids } },
        // Chép chủ đề tại thời điểm nộp để thống kê không đổi khi phân loại lại câu sau này.
        data: { isCorrect: group.isCorrect, topicId: group.topicId },
      });
    }

    const score = scoreAttempt(grades);
    await tx.attempt.update({
      where: { id: attemptId },
      data: { score: score.scoreOn10 },
    });
    return score;
  });
}

export type AttemptSummary = {
  id: string;
  startedAt: Date;
  submittedAt: Date | null;
  score: number | null;
  questionCount: number;
  subjectName: string | null;
};

export async function listAttempts(userId: string): Promise<AttemptSummary[]> {
  const rows = await prisma.attempt.findMany({
    where: { userId },
    orderBy: { startedAt: "desc" },
    take: 50,
    select: {
      id: true,
      startedAt: true,
      submittedAt: true,
      score: true,
      subject: { select: { nameVi: true } },
      _count: { select: { answers: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    startedAt: r.startedAt,
    submittedAt: r.submittedAt,
    score: r.score === null ? null : Number(r.score),
    questionCount: r._count.answers,
    subjectName: r.subject?.nameVi ?? null,
  }));
}

// Môn có câu đã duyệt của người dùng, để chọn luyện theo môn.
export async function listPracticeSubjects(
  userId: string,
): Promise<{ id: number; nameVi: string; count: number }[]> {
  const groups = await prisma.question.groupBy({
    by: ["subjectId"],
    where: PRACTICE_QUESTION_WHERE(userId),
    _count: { _all: true },
  });
  if (groups.length === 0) return [];
  const subjects = await prisma.subject.findMany({
    where: { id: { in: groups.map((g) => g.subjectId) } },
    select: { id: true, nameVi: true },
    orderBy: { id: "asc" },
  });
  return subjects.map((s) => ({
    ...s,
    count: groups.find((g) => g.subjectId === s.id)?._count._all ?? 0,
  }));
}
