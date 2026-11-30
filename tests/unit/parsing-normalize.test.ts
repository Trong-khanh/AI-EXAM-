import { describe, expect, it } from "vitest";
import {
  chunkPages,
  dropAnswers,
  hasAnswerKey,
  splitBatch,
} from "@/server/parsing/normalize";
import { splitStem } from "@/lib/passage";
import { groupLines } from "@/server/extraction/docx";

const mcq = {
  subjectCode: "ENG",
  type: "mcq",
  stem: "She ___ to school every day.",
  options: [
    { label: "A", text: "go" },
    { label: "B", text: "goes" },
  ],
  answer: "b",
};

describe("chunkPages", () => {
  it("gom trang theo thứ tự và không cắt giữa trang", () => {
    const chunks = chunkPages(
      [
        { pageNo: 1, rawText: "a".repeat(50) },
        { pageNo: 2, rawText: "b".repeat(50) },
        { pageNo: 3, rawText: "c".repeat(50) },
      ],
      120,
    );
    expect(chunks.map((c) => [c.firstPage, c.lastPage])).toEqual([
      [1, 2],
      [3, 3],
    ]);
  });

  it("trang dài hơn ngưỡng vẫn thành một chunk riêng, không bị bỏ", () => {
    const chunks = chunkPages([{ pageNo: 1, rawText: "x".repeat(500) }], 100);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].text.length).toBe(500);
  });

  it("bỏ trang trống", () => {
    expect(
      chunkPages([
        { pageNo: 1, rawText: "   " },
        { pageNo: 2, rawText: "nội dung" },
      ]),
    ).toEqual([{ text: "nội dung", firstPage: 2, lastPage: 2 }]);
  });
});

describe("groupLines (DOCX)", () => {
  it("gom dòng theo ngân sách ký tự và giữ thứ tự", () => {
    expect(groupLines("một\n\nhai\nba", 8)).toEqual(["một\nhai", "ba"]);
  });
});

describe("splitBatch", () => {
  it("nhận câu hợp lệ và giữ nguyên dữ liệu", () => {
    const result = splitBatch({ questions: [mcq] });
    expect(result.valid).toHaveLength(1);
    expect(result.valid[0].type).toBe("mcq");
    expect(result.invalid).toHaveLength(0);
  });

  it("câu trắc nghiệm thiếu lựa chọn bị đưa vào invalid, không làm mất cả batch", () => {
    const result = splitBatch({
      questions: [mcq, { ...mcq, options: [{ label: "A", text: "go" }] }],
    });
    expect(result.valid).toHaveLength(1);
    expect(result.invalid).toHaveLength(1);
    expect(result.invalid[0].raw).toBe(mcq.stem);
  });

  it("câu không có stem thì giữ phần thô (JSON) để người dùng sửa", () => {
    const result = splitBatch({ questions: [{ type: "mcq" }] });
    expect(result.invalid[0].raw).toContain('"type":"mcq"');
  });

  it("ném lỗi khi response thiếu mảng questions, để job thử lại thay vì bỏ chunk", () => {
    expect(() => splitBatch({ answer: "oops" })).toThrow("questions");
    expect(() => splitBatch(null)).toThrow("questions");
  });
});

describe("đáp án chỉ được giữ khi văn bản có khu vực đáp án", () => {
  it("nhận diện được dấu hiệu đáp án trong đề", () => {
    expect(hasAnswerKey("Đáp án: 1A 2B")).toBe(true);
    expect(hasAnswerKey("Answer key: 1-B")).toBe(true);
    expect(hasAnswerKey("Answer: B")).toBe(true);
  });

  it("không coi cụm 'answer sheet' trong hướng dẫn là đáp án", () => {
    expect(
      hasAnswerKey("mark the letter A, B, C or D on your answer sheet"),
    ).toBe(false);
  });

  it("bỏ đáp án AI tự suy ra khi văn bản không có khu vực đáp án", () => {
    const batch = splitBatch({ questions: [mcq] });
    expect(batch.valid[0].answer).toBe("b");
    expect(dropAnswers(batch).valid[0].answer).toBeNull();
  });
});

describe("splitBatch với đoạn văn dùng chung", () => {
  const question = (extra: Record<string, unknown>) => ({
    subjectCode: "ENG",
    type: "mcq",
    stem: "Question 9.",
    options: [
      { label: "A", text: "volume" },
      { label: "B", text: "number" },
    ],
    answer: null,
    ...extra,
  });

  it("ghép đoạn văn vào trước câu hỏi theo passageId, câu độc lập giữ nguyên", () => {
    const result = splitBatch({
      passages: [
        { id: "P1", text: "DIFF 2025 features the largest (9) ___ of teams." },
      ],
      questions: [
        question({ passageId: "P1" }),
        question({ passageId: null, stem: "Câu độc lập." }),
      ],
    });
    expect(splitStem(result.valid[0].stem)).toEqual({
      passage: "DIFF 2025 features the largest (9) ___ of teams.",
      question: "Question 9.",
    });
    expect(result.valid[1].stem).toBe("Câu độc lập.");
  });

  it("passageId không khớp đoạn nào hoặc đoạn văn sai cấu trúc thì giữ câu hỏi như cũ", () => {
    const result = splitBatch({
      passages: [{ id: "P1" }, "rác"],
      questions: [question({ passageId: "P1" }), question({ passageId: "P9" })],
    });
    expect(result.valid.map((q) => q.stem)).toEqual([
      "Question 9.",
      "Question 9.",
    ]);
  });
});
