import { beforeEach, describe, expect, it, vi } from "vitest";
import { PermanentJobError } from "@/server/jobs/errors";

const prismaMock = vi.hoisted(() => ({
  question: { count: vi.fn(), create: vi.fn() },
  subject: { findMany: vi.fn() },
  documentPage: { findMany: vi.fn() },
  document: { update: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: prismaMock }));

const { parseDocument } = await import("@/server/pipeline/parse-document");

const DOC_ID = "3f8b2c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const ENG_ID = 1;
const MATH_ID = 2;

const mcqEng = {
  subjectCode: "ENG",
  type: "mcq",
  stem: "She ___ to school every day.",
  options: [
    { label: "A", text: "go" },
    { label: "B", text: "goes" },
  ],
  answer: "b",
};
const mcqMath = {
  subjectCode: "MATH",
  type: "mcq",
  stem: "1 + 1 = ?",
  options: [
    { label: "A", text: "1" },
    { label: "B", text: "2" },
  ],
  answer: null,
};

function options(overrides: Partial<Parameters<typeof parseDocument>[1]> = {}) {
  return { apiKey: "sk-test", model: "deepseek-flash", ...overrides };
}

beforeEach(() => {
  vi.resetAllMocks();
  prismaMock.$transaction.mockImplementation(
    async (fn: (tx: typeof prismaMock) => Promise<unknown>) => fn(prismaMock),
  );
  prismaMock.subject.findMany.mockResolvedValue([
    { id: ENG_ID, code: "ENG" },
    { id: MATH_ID, code: "MATH" },
  ]);
  prismaMock.documentPage.findMany.mockResolvedValue([
    { pageNo: 1, rawText: "Câu 1: She ___ to school every day.\nĐáp án: 1B" },
  ]);
  prismaMock.question.count.mockResolvedValue(0);
  prismaMock.document.update.mockResolvedValue({});
});

describe("parseDocument", () => {
  it("báo lỗi vĩnh viễn khi thiếu DEEPSEEK_API_KEY, không gọi DB hay AI", async () => {
    const ask = vi.fn();
    await expect(
      parseDocument(DOC_ID, options({ apiKey: undefined, requestJson: ask })),
    ).rejects.toBeInstanceOf(PermanentJobError);
    expect(ask).not.toHaveBeenCalled();
    expect(prismaMock.question.count).not.toHaveBeenCalled();
  });

  it("chạy lại job khi đã có câu của tài liệu thì không gọi AI lần nữa", async () => {
    prismaMock.question.count.mockResolvedValue(3);
    const ask = vi.fn();
    await parseDocument(DOC_ID, options({ requestJson: ask }));
    expect(ask).not.toHaveBeenCalled();
    expect(prismaMock.document.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "ready" } }),
    );
  });

  it("ghi mọi câu với review_status pending, đáp án verified = false", async () => {
    const ask = vi.fn().mockResolvedValue({ questions: [mcqEng, mcqMath] });
    await parseDocument(DOC_ID, options({ requestJson: ask }));

    expect(ask).toHaveBeenCalledTimes(1);
    const [first, second] = prismaMock.question.create.mock.calls.map(
      (c) => (c[0] as { data: Record<string, unknown> }).data,
    );
    expect(first).toMatchObject({
      subjectId: ENG_ID,
      documentId: DOC_ID,
      questionType: "mcq",
      origin: "upload",
      reviewStatus: "pending",
      answerKeys: {
        create: { source: "official", verified: false, correctOption: "B" },
      },
    });
    expect(second).toMatchObject({
      subjectId: MATH_ID,
      reviewStatus: "pending",
    });
    expect(second.answerKeys).toBeUndefined();
    expect(prismaMock.document.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: { status: "ready" } }),
    );
  });

  it("môn không nhận ra được thì rơi về ENG", async () => {
    const ask = vi.fn().mockResolvedValue({
      questions: [{ ...mcqMath, subjectCode: "PHYSICS-XYZ", answer: null }],
    });
    await parseDocument(DOC_ID, options({ requestJson: ask }));
    const data = (
      prismaMock.question.create.mock.calls[0][0] as {
        data: { subjectId: number };
      }
    ).data;
    expect(data.subjectId).toBe(ENG_ID);
  });

  it("câu AI trả sai cấu trúc được lưu pending để người dùng sửa", async () => {
    const ask = vi
      .fn()
      .mockResolvedValue({ questions: [{ type: "mcq", stem: "Câu lỗi" }] });
    await parseDocument(DOC_ID, options({ requestJson: ask }));
    expect(prismaMock.question.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        questionType: "short_answer",
        stem: "Câu lỗi",
        reviewStatus: "pending",
        subjectId: ENG_ID,
      }),
    });
  });

  it("AI lỗi thì không ghi câu nào và không đánh dấu ready", async () => {
    const ask = vi.fn().mockRejectedValue(new Error("DeepSeek vẫn lỗi"));
    await expect(
      parseDocument(DOC_ID, options({ requestJson: ask })),
    ).rejects.toThrow("DeepSeek vẫn lỗi");
    expect(prismaMock.question.create).not.toHaveBeenCalled();
    expect(prismaMock.document.update).not.toHaveBeenCalled();
  });
});
