import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import {
  AttemptClosedError,
  InvalidAttemptError,
  NotFoundError,
  createAttempt,
  loadAttempt,
  saveAnswer,
  saveAnswerSchema,
  submitAttempt,
} from "@/server/practice/attempts";
import {
  createTestDocument,
  createTestUser,
  englishSubjectId,
} from "./helpers";

type Seed = {
  reviewStatus?: "approved" | "pending" | "rejected";
  answer?: string | null;
  source?: "official" | "ai";
};

async function createMcq(docId: string, seed: Seed = {}) {
  const answer = seed.answer === undefined ? "A" : seed.answer;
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
      reviewStatus: seed.reviewStatus ?? "approved",
      ...(answer !== null && {
        answerKeys: {
          create: {
            source: seed.source ?? "official",
            correctOption: answer,
            verified: (seed.source ?? "official") === "official",
          },
        },
      }),
    },
    select: { id: true },
  });
}

async function createTrueFalse(docId: string) {
  return prisma.question.create({
    data: {
      subjectId: await englishSubjectId(),
      documentId: docId,
      questionType: "true_false_group",
      stem: "a) ... b) ... c) ... d) ...",
      origin: "upload",
      reviewStatus: "approved",
      answerKeys: {
        create: {
          source: "official",
          correctValue: { text: "ĐSĐS" },
          verified: true,
        },
      },
    },
    select: { id: true },
  });
}

describe("luyện thi trên DB thật", () => {
  it("câu bị loại không vào lượt, câu cần xem lại vẫn vào; giữ thứ tự câu", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    const q1 = await createMcq(docId);
    await createMcq(docId, { reviewStatus: "rejected" });
    const q3 = await createMcq(docId, { reviewStatus: "pending" });

    const attempt = await createAttempt(user, { documentId: docId });
    const view = await loadAttempt(user, attempt.id);
    expect(view?.questions.map((q) => q.questionId)).toEqual([q1.id, q3.id]);
    // Chưa nộp thì không lộ đáp án.
    expect(view?.questions.every((q) => q.result === null)).toBe(true);
    expect(view?.score).toBeNull();
  });

  it("đề chưa xử lý xong hoặc chỉ còn câu bị loại thì không tạo được lượt", async () => {
    const user = await createTestUser();
    const processing = await createTestDocument(user, { status: "parsing" });
    await createMcq(processing);
    await expect(
      createAttempt(user, { documentId: processing }),
    ).rejects.toBeInstanceOf(InvalidAttemptError);

    const allRejected = await createTestDocument(user, { status: "ready" });
    await createMcq(allRejected, { reviewStatus: "rejected" });
    await expect(
      createAttempt(user, { documentId: allRejected }),
    ).rejects.toBeInstanceOf(InvalidAttemptError);
  });

  it("không dùng được câu của người khác", async () => {
    const owner = await createTestUser();
    const other = await createTestUser();
    const docId = await createTestDocument(owner, { status: "ready" });
    await createMcq(docId);
    await expect(
      createAttempt(other, { documentId: docId }),
    ).rejects.toBeInstanceOf(InvalidAttemptError);

    const attempt = await createAttempt(owner, { documentId: docId });
    expect(await loadAttempt(other, attempt.id)).toBeNull();
    await expect(submitAttempt(other, attempt.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("lưu, nộp, chấm theo thang điểm thật; câu bỏ trống và câu chưa có đáp án được 0 điểm", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    const right = await createMcq(docId, { answer: "A" });
    const wrong = await createMcq(docId, { answer: "A" });
    const skipped = await createMcq(docId, { answer: "A" });
    const noKey = await createMcq(docId, { answer: null });
    const tf = await createTrueFalse(docId);

    const attempt = await createAttempt(user, { documentId: docId });
    await saveAnswer(user, attempt.id, right.id, {
      answer: { option: "a" },
      timeSpentS: 12,
    });
    await saveAnswer(user, attempt.id, wrong.id, {
      answer: { option: "B" },
      timeSpentS: 5,
    });
    await saveAnswer(user, attempt.id, noKey.id, {
      answer: { option: "A" },
      timeSpentS: 3,
    });
    await saveAnswer(user, attempt.id, tf.id, {
      answer: { items: [true, false, false, null] },
      timeSpentS: 30,
    });

    const score = await submitAttempt(user, attempt.id);
    // 0,25 (đúng) + 0,25 (đúng/sai 2 ý) trên tổng 4 × 0,25 + 1.
    expect(score).toEqual({
      points: 0.5,
      maxPoints: 2,
      scoreOn10: 2.5,
      correct: 1,
      total: 5,
    });

    const rows = await prisma.attemptAnswer.findMany({
      where: { attemptId: attempt.id },
      select: { questionId: true, isCorrect: true, timeSpentS: true },
    });
    const byId = new Map(rows.map((r) => [r.questionId, r]));
    expect(byId.get(right.id)).toMatchObject({
      isCorrect: true,
      timeSpentS: 12,
    });
    expect(byId.get(wrong.id)?.isCorrect).toBe(false);
    expect(byId.get(skipped.id)?.isCorrect).toBe(false);
    expect(byId.get(noKey.id)?.isCorrect).toBeNull();
    expect(byId.get(tf.id)?.isCorrect).toBe(false);

    const stored = await prisma.attempt.findUniqueOrThrow({
      where: { id: attempt.id },
    });
    expect(Number(stored.score)).toBe(2.5);
    expect(stored.submittedAt).not.toBeNull();

    const view = await loadAttempt(user, attempt.id);
    const tfView = view?.questions.find((q) => q.questionId === tf.id);
    expect(tfView?.result).toMatchObject({
      isCorrect: false,
      points: 0.25,
      maxPoints: 1,
      correctAnswer: "ĐSĐS",
      answerSource: "official",
      flagged: false,
      explanation: null,
    });
  });

  it("đề không có đáp án thì chấm bằng đáp án AI giải và ghi rõ nguồn", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    const q = await createMcq(docId, { answer: "A", source: "ai" });
    const attempt = await createAttempt(user, { documentId: docId });
    await saveAnswer(user, attempt.id, q.id, {
      answer: { option: "A" },
      timeSpentS: 1,
    });
    const score = await submitAttempt(user, attempt.id);
    expect(score.correct).toBe(1);
    const view = await loadAttempt(user, attempt.id);
    expect(view?.questions[0].result?.answerSource).toBe("ai");
  });

  it("từ chối câu trả lời sai dạng hoặc lựa chọn không tồn tại", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    const q = await createMcq(docId);
    const attempt = await createAttempt(user, { documentId: docId });
    await expect(
      saveAnswer(user, attempt.id, q.id, {
        answer: { text: "A" },
        timeSpentS: 1,
      }),
    ).rejects.toBeInstanceOf(InvalidAttemptError);
    await expect(
      saveAnswer(user, attempt.id, q.id, {
        answer: { option: "D" },
        timeSpentS: 1,
      }),
    ).rejects.toBeInstanceOf(InvalidAttemptError);
  });

  it("nộp rồi thì không sửa và không nộp lại được", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    const q = await createMcq(docId);
    const attempt = await createAttempt(user, { documentId: docId });
    await submitAttempt(user, attempt.id);

    await expect(submitAttempt(user, attempt.id)).rejects.toBeInstanceOf(
      AttemptClosedError,
    );
    await expect(
      saveAnswer(user, attempt.id, q.id, {
        answer: { option: "A" },
        timeSpentS: 1,
      }),
    ).rejects.toBeInstanceOf(AttemptClosedError);
  });

  it("hai lần nộp đồng thời chỉ một lần thành công", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    await createMcq(docId);
    const attempt = await createAttempt(user, { documentId: docId });

    const results = await Promise.allSettled([
      submitAttempt(user, attempt.id),
      submitAttempt(user, attempt.id),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("lưu chạy song song với nộp: đáp án lưu trong DB luôn khớp kết quả đã chấm", async () => {
    for (let round = 0; round < 5; round++) {
      const user = await createTestUser();
      const docId = await createTestDocument(user, { status: "ready" });
      const q = await createMcq(docId, { answer: "A" });
      const attempt = await createAttempt(user, { documentId: docId });
      await saveAnswer(user, attempt.id, q.id, {
        answer: { option: "B" },
        timeSpentS: 1,
      });

      await Promise.allSettled([
        submitAttempt(user, attempt.id),
        saveAnswer(user, attempt.id, q.id, {
          answer: { option: "A" },
          timeSpentS: 2,
        }),
      ]);
      const row = await prisma.attemptAnswer.findFirstOrThrow({
        where: { attemptId: attempt.id },
        select: { userAnswer: true, isCorrect: true },
      });
      const option = (row.userAnswer as { option: string }).option;
      expect(row.isCorrect).toBe(option === "A");
    }
  });

  it("sửa đáp án sau khi nộp không đổi kết quả đã lưu", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    const q = await createMcq(docId, { answer: "A" });
    const attempt = await createAttempt(user, { documentId: docId });
    await saveAnswer(user, attempt.id, q.id, {
      answer: { option: "A" },
      timeSpentS: 1,
    });
    await submitAttempt(user, attempt.id);

    await prisma.answerKey.updateMany({
      where: { questionId: q.id },
      data: { correctOption: "B" },
    });
    const view = await loadAttempt(user, attempt.id);
    expect(view?.score?.scoreOn10).toBe(10);
    expect(view?.questions[0].result).toMatchObject({
      isCorrect: true,
      points: 0.25,
    });
  });

  it("đáp án của đề luôn thắng đáp án AI", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    const q = await createMcq(docId, { answer: null });
    await prisma.answerKey.create({
      data: {
        questionId: q.id,
        source: "ai",
        correctOption: "B",
        verified: true,
      },
    });
    await prisma.answerKey.create({
      data: {
        questionId: q.id,
        source: "official",
        correctOption: "A",
        verified: true,
      },
    });
    const attempt = await createAttempt(user, { documentId: docId });
    await saveAnswer(user, attempt.id, q.id, {
      answer: { option: "A" },
      timeSpentS: 1,
    });
    expect((await submitAttempt(user, attempt.id)).correct).toBe(1);
  });

  it("thời gian quá 24 giờ được kẹp lại, không chặn việc lưu", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    const q = await createMcq(docId);
    const attempt = await createAttempt(user, { documentId: docId });
    await saveAnswer(
      user,
      attempt.id,
      q.id,
      saveAnswerSchema.parse({ answer: { option: "A" }, timeSpentS: 200_000 }),
    );
    const row = await prisma.attemptAnswer.findFirstOrThrow({
      where: { attemptId: attempt.id },
    });
    expect(row.timeSpentS).toBe(86_400);
  });
});
