import { beforeEach, describe, expect, it, vi } from "vitest";
import { PermanentJobError } from "@/server/jobs/errors";

const prismaMock = vi.hoisted(() => ({
  question: { count: vi.fn(), create: vi.fn() },
  subject: { findMany: vi.fn() },
  documentPage: { findMany: vi.fn() },
  document: { update: vi.fn() },
  job: { create: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: prismaMock }));

const { inExamOrder, parseDocument } =
  await import("@/server/pipeline/parse-document");

const DOC_ID = "3f8b2c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const ENG_ID = 1;
const MATH_ID = 2;

const mcqEng = {
  number: 1,
  subjectCode: "ENG",
  type: "mcq",
  stem: "She ___ to school every day.",
  options: [
    { label: "A", text: "go" },
    { label: "B", text: "goes" },
    { label: "C", text: "going" },
    { label: "D", text: "gone" },
  ],
  answer: "b",
};
// Chỉ có 2 lựa chọn: không đạt kiểm tra chất lượng (đề THPT có 4 lựa chọn).
const mcqMath = {
  number: 2,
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

  it("chạy lại job khi đã có câu của tài liệu thì không gọi AI và không xếp thêm job", async () => {
    prismaMock.question.count.mockResolvedValue(3);
    const ask = vi.fn();
    await parseDocument(DOC_ID, options({ requestJson: ask }));
    expect(ask).not.toHaveBeenCalled();
    expect(prismaMock.job.create).not.toHaveBeenCalled();
  });

  it("câu đạt kiểm tra vào đề ngay, câu nghi ngờ bị gắn cờ; đáp án của đề được tin; xếp job enrich", async () => {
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
      reviewStatus: "approved",
      answerKeys: {
        create: { source: "official", verified: true, correctOption: "B" },
      },
    });
    expect(second).toMatchObject({
      subjectId: MATH_ID,
      reviewStatus: "pending",
    });
    expect(second.answerKeys).toBeUndefined();
    // Tài liệu chưa ready: chờ job enrich giải xong mới làm được.
    expect(prismaMock.document.update).toHaveBeenLastCalledWith({
      where: { id: DOC_ID },
      data: { error: null },
    });
    expect(prismaMock.job.create).toHaveBeenCalledWith({
      data: { type: "enrich", payload: { documentId: DOC_ID } },
    });
  });

  it("thiếu số câu trong dãy thì ghi cảnh báo vào tài liệu", async () => {
    const ask = vi.fn().mockResolvedValue({
      questions: [mcqEng, { ...mcqEng, number: 4, stem: "Câu khác ___." }],
    });
    await parseDocument(DOC_ID, options({ requestJson: ask }));
    const update = prismaMock.document.update.mock.lastCall?.[0] as {
      data: { error: string };
    };
    expect(update.data.error).toContain("thiếu câu số 2, 3");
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

  it("câu AI trả sai cấu trúc bị loại khỏi đề nhưng vẫn lưu để xem lại", async () => {
    const ask = vi
      .fn()
      .mockResolvedValue({ questions: [{ type: "mcq", stem: "Câu lỗi" }] });
    await parseDocument(DOC_ID, options({ requestJson: ask }));
    expect(prismaMock.question.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        questionType: "short_answer",
        stem: "Câu lỗi",
        reviewStatus: "rejected",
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
    expect(prismaMock.job.create).not.toHaveBeenCalled();
  });

  it("sắp câu theo số in trong đề khi AI trả lệch thứ tự", async () => {
    const ask = vi.fn().mockResolvedValue({
      questions: [
        { ...mcqEng, number: 2, stem: "Câu hai ___." },
        { ...mcqEng, number: 1, stem: "Câu một ___." },
      ],
    });
    await parseDocument(DOC_ID, options({ requestJson: ask }));
    const stems = prismaMock.question.create.mock.calls.map(
      (c) => (c[0] as { data: { stem: string } }).data.stem,
    );
    expect(stems).toEqual(["Câu một ___.", "Câu hai ___."]);
  });

  it("câu không có số giữ nguyên vị trí, các câu có số được sắp lại", () => {
    const q = (stem: string, number: number | null) =>
      ({ ...mcqEng, stem, number }) as Parameters<
        typeof inExamOrder
      >[0][number];
    const ordered = inExamOrder([q("36", 36), q("x", null), q("35", 35)]);
    expect(ordered.map((o) => o.stem)).toEqual(["35", "x", "36"]);
  });
});
