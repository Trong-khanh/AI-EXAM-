import { describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { aiCallsToday } from "@/server/ai/budget";
import type { DeepSeekRequest, JsonCompletion } from "@/server/ai/deepseek";
import { REPORT_PROMPT_VERSION } from "@/server/ai/report-prompt";
import {
  REPORT_JOB_TYPE,
  ReportRequestError,
  generateReport,
  getReportState,
  requestReport,
} from "@/server/analysis/report";
import { PermanentJobError } from "@/server/jobs/errors";
import { createTestDocument, createTestUser } from "./helpers";

const NO_LIMIT = 1_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Dựa vào danh mục đã seed vào DB test (npm run db:seed).
async function seedAnswers(
  userId: string,
  correct: boolean[],
  submittedAt = new Date(Date.now() - DAY_MS),
) {
  const docId = await createTestDocument(userId, { status: "ready" });
  const topic = await prisma.topic.findFirstOrThrow({
    where: { subject: { code: "ENG" }, code: "L10.NP.HIEN_TAI" },
    select: { id: true, subjectId: true },
  });
  const questions = await Promise.all(
    correct.map(() =>
      prisma.question.create({
        data: {
          subjectId: topic.subjectId,
          topicId: topic.id,
          documentId: docId,
          questionType: "mcq",
          stem: `Câu ${Math.random()}`,
          origin: "upload",
          reviewStatus: "approved",
        },
        select: { id: true },
      }),
    ),
  );
  await prisma.attempt.create({
    data: {
      userId,
      mode: "practice",
      submittedAt,
      answers: {
        create: questions.map((q, i) => ({
          questionId: q.id,
          isCorrect: correct[i],
        })),
      },
    },
  });
  return topic.id;
}

const reportJobs = (userId: string) =>
  prisma.job.findMany({
    where: {
      type: REPORT_JOB_TYPE,
      payload: { path: ["userId"], equals: userId },
    },
    select: { status: true },
  });

function fakeAi(
  reply: (sent: { subjects: { topics: { id: number }[] }[] }) => unknown,
) {
  return vi.fn(async (req: DeepSeekRequest): Promise<JsonCompletion> => ({
    data: reply(JSON.parse(req.user)),
    usage: null,
  }));
}

async function expectRefusal(promise: Promise<unknown>, reason: string) {
  await expect(promise).rejects.toBeInstanceOf(ReportRequestError);
  await expect(promise).rejects.toMatchObject({ reason });
}

describe("requestReport", () => {
  it("chưa có bài đã nộp thì từ chối; có rồi thì xếp đúng một job, bấm lại khi đang chạy thì từ chối", async () => {
    const user = await createTestUser();
    await expectRefusal(
      requestReport(user, { dailyLimit: NO_LIMIT }),
      "no_data",
    );

    await seedAnswers(user, [true, false]);
    await requestReport(user, { dailyLimit: NO_LIMIT });
    await expectRefusal(requestReport(user, { dailyLimit: NO_LIMIT }), "busy");
    expect(await reportJobs(user)).toEqual([{ status: "queued" }]);
  });

  it("bấm nhiều lần cùng lúc chỉ tạo một job", async () => {
    const user = await createTestUser();
    await seedAnswers(user, [true]);
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        requestReport(user, { dailyLimit: NO_LIMIT }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await reportJobs(user)).toHaveLength(1);
  });

  it("job báo cáo được tính vào lượt AI trong ngày", async () => {
    const user = await createTestUser();
    const before = await aiCallsToday();
    // Chèn bằng SQL để created_at lấy giờ của DB (Prisma ghi giờ lệch khi DB không ở múi UTC).
    await prisma.$executeRaw`
      INSERT INTO jobs (type, payload)
      VALUES (${REPORT_JOB_TYPE}, ${JSON.stringify({ userId: user })}::jsonb)
    `;
    expect(await aiCallsToday()).toBe(before + 1);
  });

  it("đã dùng đủ lượt thì từ chối ngay, còn một lượt thì xếp job", async () => {
    const user = await createTestUser();
    await seedAnswers(user, [true]);
    const used = await aiCallsToday();
    await expectRefusal(requestReport(user, { dailyLimit: used }), "limit");
    expect(await reportJobs(user)).toEqual([]);
    await requestReport(user, { dailyLimit: used + 1 });
    expect(await reportJobs(user)).toHaveLength(1);
  });

  it("chưa có bài nộp mới kể từ báo cáo trước thì từ chối", async () => {
    const user = await createTestUser();
    await seedAnswers(user, [true], new Date(Date.now() - 2 * DAY_MS));
    // Báo cáo tạo trước khi có mốc `through`: so với giờ tạo.
    await prisma.aiReport.create({
      data: {
        userId: user,
        periodStart: new Date(),
        periodEnd: new Date(),
        weakTopics: [],
        recommendationsMd: "{}",
        model: "m",
        promptVersion: REPORT_PROMPT_VERSION,
        createdAt: new Date(Date.now() - DAY_MS),
      },
    });
    await expectRefusal(
      requestReport(user, { dailyLimit: NO_LIMIT }),
      "no_new_data",
    );

    await seedAnswers(user, [false], new Date());
    await requestReport(user, { dailyLimit: NO_LIMIT });
    expect(await reportJobs(user)).toHaveLength(1);
  });
});

describe("generateReport", () => {
  it("lưu báo cáo với số liệu từ thống kê, bỏ chủ đề lạ; prompt không có thông tin người dùng", async () => {
    const user = await createTestUser();
    const topicId = await seedAnswers(user, [true, false, false]);
    const ask = fakeAi((sent) => ({
      summary: "Tiếng Anh còn yếu phần thì.",
      weakTopics: [
        { id: 999_999, advice: "Chủ đề lạ." },
        { id: sent.subjects[0].topics[0].id, advice: "Ôn thì hiện tại." },
      ],
      plan: ["Làm 20 câu thì mỗi ngày."],
    }));
    const before = Date.now();

    await generateReport(user, {
      apiKey: "khoa-test",
      model: "model-test",
      dailyLimit: NO_LIMIT,
      requestCompletion: ask,
    });

    expect(ask).toHaveBeenCalledTimes(1);
    const req = ask.mock.calls[0][0];
    expect(req).toMatchObject({ thinking: false, maxAttempts: 1 });
    const email = (
      await prisma.user.findUniqueOrThrow({
        where: { id: user },
        select: { email: true },
      })
    ).email;
    expect(req.user).not.toContain(user);
    expect(req.user).not.toContain(email);

    const state = await getReportState(user);
    expect(state.pending).toBe(false);
    expect(state.error).toBeNull();
    expect(state.report).toMatchObject({
      model: "model-test",
      summary: "Tiếng Anh còn yếu phần thì.",
      plan: ["Làm 20 câu thì mỗi ngày."],
      weakTopics: [
        {
          topicId,
          path: [
            "Lớp 10",
            "Ngữ pháp",
            "Thì hiện tại đơn và hiện tại tiếp diễn",
          ],
          correct: 1,
          total: 3,
          advice: "Ôn thì hiện tại.",
        },
      ],
    });
    expect(state.report!.weakTopics[0].ratio).toBeCloseTo(1 / 3);
    expect(state.report!.createdAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(state.report!.createdAt.getTime()).toBeLessThanOrEqual(Date.now());
    const days =
      (state.report!.periodEnd.getTime() -
        state.report!.periodStart.getTime()) /
      DAY_MS;
    expect(days).toBe(29);
  });

  it("bài nộp sát lúc tạo báo cáo (đồng hồ web chậm hơn worker) vẫn được tạo báo cáo mới", async () => {
    const user = await createTestUser();
    await seedAnswers(user, [true]);
    await generateReport(user, {
      apiKey: "khoa-test",
      model: "m",
      dailyLimit: NO_LIMIT,
      requestCompletion: fakeAi(() => ({ summary: "Ổn." })),
    });
    await seedAnswers(user, [false], new Date(Date.now() - 30_000));
    await requestReport(user, { dailyLimit: NO_LIMIT });
    expect(await reportJobs(user)).toHaveLength(1);
  });

  it("bài nộp ngay trước khi tạo báo cáo đã nằm trong báo cáo, bấm lại thì từ chối", async () => {
    const user = await createTestUser();
    await seedAnswers(user, [true], new Date(Date.now() - 10_000));
    await generateReport(user, {
      apiKey: "khoa-test",
      model: "m",
      dailyLimit: NO_LIMIT,
      requestCompletion: fakeAi(() => ({ summary: "Ổn." })),
    });
    await expectRefusal(
      requestReport(user, { dailyLimit: NO_LIMIT }),
      "no_new_data",
    );
  });

  it("khi chạy, job hiện tại đã nằm trong số đếm nên chỉ dừng khi vượt hẳn hạn mức", async () => {
    const user = await createTestUser();
    await seedAnswers(user, [true]);
    // Chèn bằng SQL để created_at lấy giờ của DB (Prisma ghi giờ lệch khi DB không ở múi UTC).
    await prisma.$executeRaw`
      INSERT INTO jobs (type, payload)
      VALUES (${REPORT_JOB_TYPE}, ${JSON.stringify({ userId: user })}::jsonb)
    `;
    const used = await aiCallsToday();
    const ask = fakeAi(() => ({ summary: "Ổn." }));
    const options = { apiKey: "khoa-test", model: "m", requestCompletion: ask };

    await generateReport(user, { ...options, dailyLimit: used });
    expect(ask).toHaveBeenCalledTimes(1);
    await expect(
      generateReport(user, { ...options, dailyLimit: used - 1 }),
    ).rejects.toThrow("hết lượt");
  });

  it("AI trả rác thì báo lỗi và không lưu gì", async () => {
    const user = await createTestUser();
    await seedAnswers(user, [true]);
    const ask = fakeAi(() => ({ weakTopics: [] }));
    await expect(
      generateReport(user, {
        apiKey: "khoa-test",
        model: "m",
        dailyLimit: NO_LIMIT,
        requestCompletion: ask,
      }),
    ).rejects.toThrow("nhận xét");
    expect(await prisma.aiReport.count({ where: { userId: user } })).toBe(0);
  });

  it("hết lượt hoặc không có dữ liệu thì dừng hẳn, không gọi AI", async () => {
    const user = await createTestUser();
    const ask = fakeAi(() => ({ summary: "x" }));
    const options = {
      apiKey: "khoa-test",
      model: "m",
      requestCompletion: ask,
    };
    await expect(
      generateReport(user, { ...options, dailyLimit: NO_LIMIT }),
    ).rejects.toBeInstanceOf(PermanentJobError);

    await seedAnswers(user, [true]);
    // Hạn mức âm thì số lượt đã dùng (≥ 0) luôn vượt; không dựa vào job vừa xếp vì ngày của job phụ thuộc múi giờ DB.
    await expect(
      generateReport(user, { ...options, dailyLimit: -1 }),
    ).rejects.toThrow("hết lượt");
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("getReportState", () => {
  it("đang có job thì pending; job thất bại hẳn thì trả lỗi", async () => {
    const user = await createTestUser();
    expect(await getReportState(user)).toEqual({
      report: null,
      pending: false,
      error: null,
    });

    await seedAnswers(user, [true]);
    await requestReport(user, { dailyLimit: NO_LIMIT });
    // Lỗi tạm thời, job đang chờ thử lại: vẫn là đang tạo, chưa báo lỗi.
    await prisma.job.updateMany({
      where: {
        type: REPORT_JOB_TYPE,
        payload: { path: ["userId"], equals: user },
      },
      data: { lastError: "HTTP 503" },
    });
    expect(await getReportState(user)).toMatchObject({
      pending: true,
      error: null,
    });

    await prisma.job.updateMany({
      where: {
        type: REPORT_JOB_TYPE,
        payload: { path: ["userId"], equals: user },
      },
      data: { status: "failed", lastError: "Hết lượt." },
    });
    expect(await getReportState(user)).toEqual({
      report: null,
      pending: false,
      error: "Hết lượt.",
    });
  });
});
