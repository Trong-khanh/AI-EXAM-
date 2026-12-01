import { describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { aiCallsToday } from "@/server/ai/budget";
import type { JsonCompletion } from "@/server/ai/deepseek";
import { ENRICH_PROMPT_VERSION } from "@/server/ai/enrich-prompt";
import { deferJobUntilTomorrow } from "@/server/jobs/queue";
import {
  DEFERRED_NOTICE,
  ENRICH_BATCH_SIZE,
  enrichDocument,
} from "@/server/pipeline/enrich-document";
import {
  createAttempt,
  loadAttempt,
  saveAnswer,
  submitAttempt,
} from "@/server/practice/attempts";
import { updateQuestion } from "@/server/review/questions";
import {
  createTestDocument,
  createTestUser,
  englishSubjectId,
} from "./helpers";

const MODEL = "deepseek-flash";
const options = ["A", "B", "C", "D"].map((label) => ({
  label,
  text: `option ${label}`,
}));

const explanation = {
  summary: "Ý chính.",
  steps: ["Bước một."],
  options: [{ label: "A", why: "Vì sao." }],
  example: "Ví dụ tương tự.",
  tip: "Mẹo nhớ.",
};

async function createMcq(docId: string, official: string | null = null) {
  return prisma.question.create({
    data: {
      subjectId: await englishSubjectId(),
      documentId: docId,
      questionType: "mcq",
      stem: `Question ${Math.random()}`,
      options,
      origin: "upload",
      reviewStatus: "approved",
      ...(official && {
        answerKeys: {
          create: {
            source: "official",
            correctOption: official,
            verified: true,
          },
        },
      }),
    },
    select: { id: true },
  });
}

// AI giả: trả mọi câu trong lô với cùng đáp án (hoặc theo hàm tuỳ chọn).
function fakeAi(answerFor: (index: number) => string | null = () => "B") {
  return vi.fn(async (req: { user: string }): Promise<JsonCompletion> => {
    const { questions } = JSON.parse(req.user) as {
      questions: { index: number }[];
    };
    return {
      data: {
        items: questions.map((q) => ({
          index: q.index,
          answer: answerFor(q.index),
          ...explanation,
        })),
      },
      usage: { inputTokens: 600, outputTokens: 1200 },
    };
  });
}

const run = (
  docId: string,
  ask: ReturnType<typeof fakeAi>,
  dailyLimit = 1_000_000,
) =>
  enrichDocument(docId, {
    apiKey: "khoa-test",
    model: MODEL,
    dailyLimit,
    requestCompletion: ask,
  });

async function enrichJobs(docId: string): Promise<number> {
  const rows = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM jobs WHERE type = 'enrich' AND payload->>'documentId' = ${docId}
  `;
  return Number(rows[0].n);
}

describe("enrichDocument trên DB thật", () => {
  it("đề không có đáp án: lưu đáp án AI và lời giải theo lô; còn câu thì xếp job tiếp, hết câu thì ready", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "parsing" });
    const total = ENRICH_BATCH_SIZE + 2;
    for (let i = 0; i < total; i++) await createMcq(docId);
    const ask = fakeAi();

    expect(await run(docId, ask)).toBe("more");
    expect(await enrichJobs(docId)).toBe(1);
    let doc = await prisma.document.findUniqueOrThrow({ where: { id: docId } });
    expect(doc.status).toBe("parsing");

    expect(await run(docId, ask)).toBe("done");
    expect(ask).toHaveBeenCalledTimes(2);
    doc = await prisma.document.findUniqueOrThrow({ where: { id: docId } });
    expect(doc.status).toBe("ready");

    const keys = await prisma.answerKey.findMany({
      where: { question: { documentId: docId } },
    });
    expect(keys).toHaveLength(total);
    expect(
      keys.every((k) => k.source === "ai" && k.correctOption === "B"),
    ).toBe(true);
    const explanations = await prisma.aiExplanation.findMany({
      where: { question: { documentId: docId } },
    });
    expect(explanations).toHaveLength(total);
    expect(explanations[0]).toMatchObject({
      model: MODEL,
      promptVersion: ENRICH_PROMPT_VERSION,
      inputTokens: 100,
      outputTokens: 200,
    });

    // Đã giải hết thì chạy lại không gọi AI nữa (cache theo câu, model, phiên bản prompt).
    expect(await run(docId, ask)).toBe("done");
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("đề có đáp án: AI không ghi đè; AI giải khác thì câu bị gắn cờ cần xem lại", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "parsing" });
    const agree = await createMcq(docId, "B");
    const disagree = await createMcq(docId, "C");

    await run(
      docId,
      fakeAi(() => "B"),
    );

    const rows = await prisma.question.findMany({
      where: { id: { in: [agree.id, disagree.id] } },
      include: { answerKeys: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(agree.id)?.reviewStatus).toBe("approved");
    expect(byId.get(disagree.id)?.reviewStatus).toBe("pending");
    expect(byId.get(disagree.id)?.answerKeys).toEqual([
      expect.objectContaining({ source: "official", correctOption: "C" }),
    ]);
  });

  it("AI không giải được hoặc trả đáp án sai dạng: không lưu đáp án, gắn cờ cần xem lại", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "parsing" });
    const q1 = await createMcq(docId);
    const q2 = await createMcq(docId);

    await run(
      docId,
      fakeAi((i) => (i === 1 ? null : "Z")),
    );

    const rows = await prisma.question.findMany({
      where: { id: { in: [q1.id, q2.id] } },
      include: { answerKeys: true, explanations: true },
    });
    for (const row of rows) {
      expect(row.reviewStatus).toBe("pending");
      expect(row.answerKeys).toHaveLength(0);
      expect(row.explanations).toHaveLength(1);
    }
  });

  it("AI lỗi hoặc không trả câu nào hợp lệ: báo lỗi, không ghi gì", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "parsing" });
    await createMcq(docId);

    const failing = vi.fn(async () => {
      throw new Error("DeepSeek vẫn lỗi");
    });
    await expect(
      enrichDocument(docId, {
        apiKey: "k",
        model: MODEL,
        dailyLimit: 1_000_000,
        requestCompletion: failing,
      }),
    ).rejects.toThrow("DeepSeek vẫn lỗi");

    const empty = vi.fn(async (): Promise<JsonCompletion> => ({
      data: { items: [] },
      usage: null,
    }));
    await expect(
      enrichDocument(docId, {
        apiKey: "k",
        model: MODEL,
        dailyLimit: 1_000_000,
        requestCompletion: empty,
      }),
    ).rejects.toThrow("không trả về lời giải hợp lệ");

    expect(
      await prisma.aiExplanation.count({
        where: { question: { documentId: docId } },
      }),
    ).toBe(0);
    expect(await enrichJobs(docId)).toBe(0);
    const doc = await prisma.document.findUniqueOrThrow({
      where: { id: docId },
    });
    expect(doc.status).toBe("parsing");
  });

  it("hết lượt AI trong ngày: không gọi AI, ghi thông báo tạm dừng; giải tiếp được thì gỡ thông báo", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "parsing" });
    await prisma.document.update({
      where: { id: docId },
      data: { error: "Có thể thiếu câu số 2." },
    });
    await createMcq(docId);
    const ask = fakeAi();

    const used = await aiCallsToday();
    expect(await run(docId, ask, used - 1)).toBe("deferred");
    expect(ask).not.toHaveBeenCalled();
    let doc = await prisma.document.findUniqueOrThrow({ where: { id: docId } });
    expect(doc.error).toBe(`Có thể thiếu câu số 2.\n${DEFERRED_NOTICE}`);

    // Hoãn lần nữa không ghi trùng thông báo.
    await run(docId, ask, used - 1);
    doc = await prisma.document.findUniqueOrThrow({ where: { id: docId } });
    expect(doc.error).toBe(`Có thể thiếu câu số 2.\n${DEFERRED_NOTICE}`);

    expect(await run(docId, ask)).toBe("done");
    doc = await prisma.document.findUniqueOrThrow({ where: { id: docId } });
    expect(doc.error).toBe("Có thể thiếu câu số 2.");
    expect(doc.status).toBe("ready");
  });

  it("hoãn job tới 0 giờ hôm sau (giờ Việt Nam) và không tính là một lần thử", async () => {
    const job = await prisma.job.create({
      data: {
        type: "it-test",
        payload: {},
        status: "running",
        attempts: 1,
        lockedAt: new Date(),
      },
    });
    await deferJobUntilTomorrow(job.id);
    const rows = await prisma.$queryRaw<
      { status: string; attempts: number; next_midnight: boolean }[]
    >`
      SELECT status::text, attempts,
        run_after = (date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') + interval '1 day')
                    AT TIME ZONE 'Asia/Ho_Chi_Minh' AS next_midnight
      FROM jobs WHERE id = ${job.id}
    `;
    expect(rows[0]).toEqual({
      status: "queued",
      attempts: 0,
      next_midnight: true,
    });
  });

  it("luồng đầy đủ: giải đề → làm bài → kết quả có đáp án AI và lời giải", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "parsing" });
    const q = await createMcq(docId);
    await run(
      docId,
      fakeAi(() => "B"),
    );

    const attempt = await createAttempt(user, { documentId: docId });
    await saveAnswer(user, attempt.id, q.id, {
      answer: { option: "A" },
      timeSpentS: 5,
    });
    await submitAttempt(user, attempt.id);

    const view = await loadAttempt(user, attempt.id);
    expect(view?.questions[0].result).toMatchObject({
      isCorrect: false,
      correctAnswer: "B",
      answerSource: "ai",
      explanation,
    });
  });

  it("không đưa câu người dùng vừa loại trở lại đề, và chỉ có một chuỗi job", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "parsing" });
    for (let i = 0; i < ENRICH_BATCH_SIZE + 1; i++) await createMcq(docId, "C");
    const target = await prisma.question.findFirstOrThrow({
      where: { documentId: docId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    // Người dùng loại câu trong lúc AI đang giải (giả lập bằng cách loại ngay trong lời gọi AI).
    const ask = vi.fn(
      async (req: { user: string }): Promise<JsonCompletion> => {
        await prisma.question.update({
          where: { id: target.id },
          data: { reviewStatus: "rejected" },
        });
        return fakeAi(() => "B")(req);
      },
    );
    await run(docId, ask);
    await run(docId, ask);

    const row = await prisma.question.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(row.reviewStatus).toBe("rejected");
    expect(await enrichJobs(docId)).toBe(1);
  });

  it("người dùng sửa câu trong lúc AI đang giải: bỏ lời giải cũ của câu đó, giải lại theo nội dung mới", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "parsing" });
    const target = await createMcq(docId);
    const other = await createMcq(docId);
    const prompts: string[] = [];
    let editDuringCall = true;
    const ask = vi.fn(
      async (req: { user: string }): Promise<JsonCompletion> => {
        prompts.push(req.user);
        if (editDuringCall) {
          editDuringCall = false;
          await updateQuestion(user, target.id, { stem: "Câu đã sửa" });
        }
        return fakeAi(() => "B")(req);
      },
    );

    expect(await run(docId, ask)).toBe("more");
    const stale = await prisma.question.findUniqueOrThrow({
      where: { id: target.id },
      include: { answerKeys: true, explanations: true },
    });
    expect(stale.answerKeys).toEqual([]);
    expect(stale.explanations).toEqual([]);
    expect(
      await prisma.aiExplanation.count({ where: { questionId: other.id } }),
    ).toBe(1);
    expect(await enrichJobs(docId)).toBe(1);

    expect(await run(docId, ask)).toBe("done");
    expect(prompts[1]).toContain("Câu đã sửa");
    expect(
      await prisma.aiExplanation.count({ where: { questionId: target.id } }),
    ).toBe(1);
  });

  it("đáp án người dùng tự sửa được gửi cho AI thay đáp án của đề, và AI khác ý cũng không gắn cờ lại", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "parsing" });
    const q = await createMcq(docId, "C");
    await updateQuestion(user, q.id, { answer: "B", reviewStatus: "approved" });
    const ask = fakeAi(() => "D");

    await run(docId, ask);

    const sent = JSON.parse(ask.mock.calls[0][0].user) as {
      questions: { officialAnswer: string | null }[];
    };
    expect(sent.questions[0].officialAnswer).toBe("B");
    const row = await prisma.question.findUniqueOrThrow({
      where: { id: q.id },
      include: { answerKeys: { orderBy: { source: "asc" } } },
    });
    expect(row.reviewStatus).toBe("approved");
    expect(row.answerKeys.map((k) => [k.source, k.correctOption])).toEqual([
      ["official", "C"],
      ["user", "B"],
    ]);
  });

  it("hạn mức tính job vào ngày được phép chạy: job hoãn từ hôm qua tính hôm nay, job hoãn sang mai thì không", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "parsing" });
    const payload = JSON.stringify({ documentId: docId });
    const before = await aiCallsToday();
    await prisma.$executeRaw`
      INSERT INTO jobs (type, payload, created_at, run_after) VALUES
        ('enrich', ${payload}::jsonb, now() - interval '1 day',
         date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')
    `;
    expect(await aiCallsToday()).toBe(before + 1);
    await prisma.$executeRaw`
      INSERT INTO jobs (type, payload, created_at, run_after) VALUES
        ('enrich', ${payload}::jsonb, now(),
         (date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') + interval '1 day') AT TIME ZONE 'Asia/Ho_Chi_Minh')
    `;
    expect(await aiCallsToday()).toBe(before + 1);
  });

  it("lô rỗng (đã giải hết) cũng gỡ thông báo tạm dừng khi chuyển ready", async () => {
    const user = await createTestUser();
    const docId = await createTestDocument(user, { status: "parsing" });
    await prisma.document.update({
      where: { id: docId },
      data: { error: DEFERRED_NOTICE },
    });
    expect(await run(docId, fakeAi())).toBe("done");
    const doc = await prisma.document.findUniqueOrThrow({
      where: { id: docId },
    });
    expect(doc).toMatchObject({ status: "ready", error: null });
  });
});
