import { describe, expect, it } from "vitest";
import {
  checkQuality,
  describeMissing,
  type QualityInput,
} from "@/server/parsing/quality";
import { composeStem } from "@/lib/passage";

const fourOptions = ["A", "B", "C", "D"].map((label) => ({
  label,
  text: `lựa chọn ${label}`,
}));

const mcq = (
  stem: string,
  extra: Partial<QualityInput> = {},
): QualityInput => ({
  type: "mcq",
  stem,
  options: fourOptions,
  ...extra,
});

describe("checkQuality", () => {
  it("câu trắc nghiệm đủ 4 lựa chọn A-D và đề đánh số liên tục thì đạt", () => {
    const report = checkQuality([
      mcq("Câu một", { number: 1 }),
      mcq("Câu hai", { number: 2 }),
    ]);
    expect(report).toEqual({ flags: [[], []], missingNumbers: [] });
  });

  it("gắn cờ trắc nghiệm thiếu lựa chọn, nhãn lạ hoặc lựa chọn trống", () => {
    const { flags } = checkQuality([
      mcq("Thiếu", { options: fourOptions.slice(0, 3) }),
      mcq("Nhãn lạ", {
        options: ["A", "B", "C", "E"].map((label) => ({ label, text: "x" })),
      }),
      mcq("Trống", {
        options: fourOptions.map((o, i) => (i === 2 ? { ...o, text: " " } : o)),
      }),
    ]);
    expect(flags[0]).toEqual(["Có 3 lựa chọn, đề thường có 4."]);
    expect(flags[1]).toEqual(["Nhãn lựa chọn lạ: A, B, C, E."]);
    expect(flags[2]).toEqual(["Có lựa chọn bị trống."]);
  });

  it("câu đúng/sai phải có đủ 4 ý a, b, c, d", () => {
    const { flags } = checkQuality([
      {
        type: "true_false_group",
        stem: "Đoạn văn.\na) ý một\nb) ý hai\nc) ý ba\nd) ý bốn",
        options: null,
      },
      {
        type: "true_false_group",
        stem: "Đoạn văn.\na) ý một\nb) ý hai",
        options: null,
      },
    ]);
    expect(flags[0]).toEqual([]);
    expect(flags[1]).toEqual(["Không thấy ý c, d)."]);
  });

  it("gắn cờ câu trùng nội dung (không phân biệt hoa thường, khoảng trắng) và trùng số câu", () => {
    const { flags } = checkQuality([
      mcq("She  goes to school", { number: 1 }),
      mcq("she goes to school", { number: 2 }),
      mcq("Câu khác", { number: 2 }),
    ]);
    expect(flags[0]).toEqual([]);
    expect(flags[1]).toEqual(["Trùng nội dung với câu thứ 1."]);
    expect(flags[2]).toEqual(["Trùng số câu 2 với câu thứ 2."]);
  });

  it("phát hiện câu bị thiếu trong dãy đánh số", () => {
    const report = checkQuality([
      mcq("a", { number: 1 }),
      mcq("b", { number: 4 }),
      mcq("c", { number: null }),
    ]);
    expect(report.missingNumbers).toEqual([2, 3]);
  });
});

describe("checkQuality: đoạn văn và câu trùng", () => {
  it("câu hỏi ngắn nhắc tới đoạn văn hoặc chỉ là chỗ trống mà không có đoạn văn thì bị gắn cờ", () => {
    const { flags } = checkQuality([
      mcq("The word settle in paragraph 1 mostly means _______."),
      mcq("(30) _______"),
      mcq("Question 31."),
      mcq(composeStem("Đoạn văn có chỗ (32) ___.", "(32) _______")),
      mcq("She ___ to school every day."),
    ]);
    const missing = "Câu cần đoạn văn nhưng không tìm thấy đoạn văn.";
    expect(flags.map((f) => f.includes(missing))).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it("các chỗ trống cùng đoạn văn có câu hỏi giống nhau nhưng lựa chọn khác thì không bị coi là trùng", () => {
    const passage = "Bài điền từ (9) ___ (10) ___.";
    const { flags } = checkQuality([
      mcq(composeStem(passage, "_______")),
      mcq(composeStem(passage, "_______"), {
        options: ["A", "B", "C", "D"].map((label) => ({
          label,
          text: `khác ${label}`,
        })),
      }),
    ]);
    expect(flags).toEqual([[], []]);
  });
});

describe("describeMissing", () => {
  it("không thiếu thì không có cảnh báo", () => {
    expect(describeMissing([])).toBeNull();
  });

  it("liệt kê tối đa 10 số rồi gộp phần còn lại", () => {
    const text = describeMissing(Array.from({ length: 12 }, (_, i) => i + 1));
    expect(text).toContain("1, 2, 3, 4, 5, 6, 7, 8, 9, 10 và 2 câu khác");
  });
});
