import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { getTopicStats } from "@/server/analysis/stats";
import { createTestDocument, createTestUser } from "./helpers";

// Dựa vào danh mục đã seed vào DB test (npm run db:seed).
async function topicId(subjectCode: string, code: string) {
  const topic = await prisma.topic.findFirstOrThrow({
    where: { subject: { code: subjectCode }, code },
    select: { id: true },
  });
  return topic.id;
}

async function subjectId(code: string) {
  const subject = await prisma.subject.findUniqueOrThrow({
    where: { code },
    select: { id: true },
  });
  return subject.id;
}

async function createQuestion(
  docId: string,
  subject: number,
  topic: number | null,
) {
  const question = await prisma.question.create({
    data: {
      subjectId: subject,
      topicId: topic,
      documentId: docId,
      questionType: "mcq",
      stem: `Câu ${Math.random()}`,
      options: [
        { label: "A", text: "a" },
        { label: "B", text: "b" },
      ],
      origin: "upload",
      reviewStatus: "approved",
    },
    select: { id: true },
  });
  return question.id;
}

const DAY_MS = 24 * 60 * 60 * 1000;

async function createAttempt(
  userId: string,
  answers: [questionId: string, isCorrect: boolean | null][],
  submittedDaysAgo: number | null = 1,
) {
  await prisma.attempt.create({
    data: {
      userId,
      mode: "practice",
      submittedAt:
        submittedDaysAgo === null
          ? null
          : new Date(Date.now() - submittedDaysAgo * DAY_MS),
      answers: {
        create: answers.map(([questionId, isCorrect]) => ({
          questionId,
          isCorrect,
        })),
      },
    },
  });
}

describe("getTopicStats trên DB thật", () => {
  it("cộng dồn lên Phần và Lớp, gom câu chưa phân loại, tìm chủ đề yếu", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    const eng = await subjectId("ENG");
    const tense = await topicId("ENG", "L10.NP.HIEN_TAI");
    const passive = await topicId("ENG", "L10.NP.BI_DONG");
    const [q1, q2, q3, q4, q5, q6] = await Promise.all([
      createQuestion(docId, eng, tense),
      createQuestion(docId, eng, tense),
      createQuestion(docId, eng, tense),
      createQuestion(docId, eng, passive),
      createQuestion(docId, eng, null),
      createQuestion(docId, eng, passive),
    ]);
    await createAttempt(user, [
      [q1, true],
      [q2, false],
      [q3, false],
      [q4, true],
      [q5, false],
      // Chưa có đáp án đáng tin: không tính.
      [q6, null],
    ]);

    const stats = await getTopicStats(user);

    expect(stats.days).toBe(30);
    expect(stats.subjects).toHaveLength(1);
    const [english] = stats.subjects;
    expect(english).toMatchObject({
      nameVi: "Tiếng Anh",
      tally: { correct: 2, total: 5, earned: 0.5, max: 1.25 },
      unclassified: { correct: 0, total: 1 },
    });
    const [grade10] = english.children;
    expect(grade10).toMatchObject({ code: "L10", tally: { total: 4 } });
    expect(grade10.children.map((n) => n.code)).toEqual(["L10.NP"]);
    expect(
      grade10.children[0].children.map((n) => [n.code, n.tally.correct]),
    ).toEqual([
      ["L10.NP.HIEN_TAI", 1],
      ["L10.NP.BI_DONG", 1],
    ]);
    expect(stats.weakTopics.map((w) => w.code)).toEqual(["L10.NP.HIEN_TAI"]);
    expect(stats.weakTopics[0].path).toEqual([
      "Lớp 10",
      "Ngữ pháp",
      "Thì hiện tại đơn và hiện tại tiếp diễn",
    ]);
  });

  it("chỉ tính bài đã nộp của chính người dùng, trong khoảng ngày đã chọn", async () => {
    const user = await createTestUser();
    const other = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    const eng = await subjectId("ENG");
    const q = await createQuestion(docId, eng, null);
    await createAttempt(user, [[q, true]], 5);
    await createAttempt(user, [[q, true]], 40);
    await createAttempt(user, [[q, true]], null);
    await createAttempt(other, [[q, true]], 1);

    const recent = await getTopicStats(user);
    expect(recent.subjects[0].tally.total).toBe(1);
    const longer = await getTopicStats(user, { days: 60 });
    expect(longer.subjects[0].tally.total).toBe(2);
  });

  it("lọc theo môn; chủ đề lấy theo câu hỏi hiện tại, không theo bản chép lúc nộp", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "ready" });
    const eng = await subjectId("ENG");
    const his = await subjectId("HIS");
    const engQ = await createQuestion(docId, eng, null);
    const hisQ = await createQuestion(docId, his, null);
    await createAttempt(user, [
      [engQ, true],
      [hisQ, false],
    ]);
    // Câu được gắn chủ đề sau khi đã nộp bài.
    await prisma.question.update({
      where: { id: hisQ },
      data: { topicId: await topicId("HIS", "L12.KC.CHONG_MY") },
    });

    const stats = await getTopicStats(user, { subjectId: his });
    expect(stats.subjects.map((s) => s.nameVi)).toEqual(["Lịch sử"]);
    expect(stats.subjects[0].unclassified.total).toBe(0);
    expect(stats.subjects[0].children[0].code).toBe("L12");

    const none = await getTopicStats(user, {
      subjectId: await subjectId("GEO"),
    });
    expect(none).toEqual({ days: 30, subjects: [], weakTopics: [] });
  });
});
