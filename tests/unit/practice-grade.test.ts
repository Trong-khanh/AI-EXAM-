import { describe, expect, it } from "vitest";
import {
  gradeAnswer,
  maxPointsFor,
  parseTrueFalseKey,
  scoreAttempt,
  shortAnswerMatches,
} from "@/server/practice/grade";

const mcqKey = (option: string) => ({
  correctOption: option,
  correctValue: null,
});
const textKey = (text: string) => ({
  correctOption: null,
  correctValue: { text },
});

describe("gradeAnswer: trắc nghiệm", () => {
  it("đúng được 0,25 điểm, không phân biệt hoa thường", () => {
    expect(gradeAnswer("mcq", "ENG", mcqKey("B"), { option: "b" })).toEqual({
      isCorrect: true,
      points: 0.25,
      maxPoints: 0.25,
    });
  });

  it("sai được 0 điểm", () => {
    expect(gradeAnswer("mcq", "ENG", mcqKey("B"), { option: "C" })).toEqual({
      isCorrect: false,
      points: 0,
      maxPoints: 0.25,
    });
  });

  it("bỏ trống là sai, 0 điểm", () => {
    expect(gradeAnswer("mcq", "ENG", mcqKey("B"), null).isCorrect).toBe(false);
    expect(gradeAnswer("mcq", "ENG", mcqKey("B"), { option: " " }).points).toBe(
      0,
    );
  });

  it("chưa có đáp án thì không chấm, 0 điểm, vẫn tính điểm tối đa", () => {
    expect(gradeAnswer("mcq", "ENG", null, { option: "A" })).toEqual({
      isCorrect: null,
      points: 0,
      maxPoints: 0.25,
    });
    expect(
      gradeAnswer("mcq", "ENG", mcqKey(""), { option: "A" }).isCorrect,
    ).toBeNull();
  });
});

describe("gradeAnswer: đúng/sai 4 ý", () => {
  const key = textKey("Đ S Đ S");

  it.each([
    [[true, false, true, false], 1, true],
    [[true, false, true, true], 0.5, false],
    [[true, false, false, true], 0.25, false],
    [[true, true, false, true], 0.1, false],
    [[false, true, false, true], 0, false],
  ])("trả lời %j được %d điểm", (items, points, isCorrect) => {
    expect(gradeAnswer("true_false_group", "PHY", key, { items })).toEqual({
      isCorrect,
      points,
      maxPoints: 1,
    });
  });

  it("ý bỏ trống không được tính là đúng", () => {
    const result = gradeAnswer("true_false_group", "PHY", key, {
      items: [true, null, null, null],
    });
    expect(result.points).toBe(0.1);
    expect(gradeAnswer("true_false_group", "PHY", key, null)).toEqual({
      isCorrect: false,
      points: 0,
      maxPoints: 1,
    });
  });

  it("đáp án không đọc được thì không chấm", () => {
    expect(
      gradeAnswer("true_false_group", "PHY", textKey("xem lời giải"), {
        items: [true, true, true, true],
      }).isCorrect,
    ).toBeNull();
  });
});

describe("parseTrueFalseKey", () => {
  it.each([
    ["ĐSĐS", [true, false, true, false]],
    ["Đ, S, S, Đ", [true, false, false, true]],
    ["a) Đúng b) Sai c) Đúng d) Đúng", [true, false, true, true]],
    ["a. Sai; b. Sai; c. Đúng; d. Sai", [false, false, true, false]],
    ["T F T F", [true, false, true, false]],
  ])("đọc %s", (text, expected) => {
    expect(parseTrueFalseKey(text)).toEqual(expected);
  });

  it("đọc được chữ Đ viết dạng tổ hợp (NFD)", () => {
    expect(parseTrueFalseKey("Đúng Sai Đúng Sai".normalize("NFD"))).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });

  it.each(["ĐSĐ", "ĐSĐSĐ", "1Đ 2S 3Đ 4S", "xem lời giải"])(
    "từ chối %s",
    (text) => {
      expect(parseTrueFalseKey(text)).toBeNull();
    },
  );
});

describe("gradeAnswer: trả lời ngắn", () => {
  it("Toán được 0,5 điểm, môn khác 0,25 điểm", () => {
    expect(maxPointsFor("short_answer", "MATH")).toBe(0.5);
    expect(maxPointsFor("short_answer", "CHE")).toBe(0.25);
    expect(
      gradeAnswer("short_answer", "MATH", textKey("0,5"), { text: "0.5" }),
    ).toEqual({ isCorrect: true, points: 0.5, maxPoints: 0.5 });
  });

  it("bỏ trống là sai", () => {
    expect(
      gradeAnswer("short_answer", "MATH", textKey("12"), { text: "  " }),
    ).toEqual({ isCorrect: false, points: 0, maxPoints: 0.5 });
    expect(
      gradeAnswer("short_answer", "MATH", textKey("12"), null).isCorrect,
    ).toBe(false);
  });

  it("chưa có đáp án thì không chấm", () => {
    expect(
      gradeAnswer("short_answer", "MATH", textKey(" "), { text: "12" })
        .isCorrect,
    ).toBeNull();
  });
});

describe("shortAnswerMatches", () => {
  it.each([
    ["0,5", "0.5"],
    ["12", " 12 "],
    ["-1,25", "-1.25"],
    ["Hà Nội", "  hà   nội "],
  ])("%s khớp %s", (expected, given) => {
    expect(shortAnswerMatches(expected, given)).toBe(true);
  });

  it.each([
    ["12", "13"],
    ["0,5", "0,05"],
    ["Hà Nội", "Ha Noi"],
  ])("%s không khớp %s", (expected, given) => {
    expect(shortAnswerMatches(expected, given)).toBe(false);
  });
});

describe("scoreAttempt", () => {
  it("cộng điểm thật và quy về thang 10", () => {
    const score = scoreAttempt([
      { isCorrect: true, points: 0.25, maxPoints: 0.25 },
      { isCorrect: false, points: 0, maxPoints: 0.25 },
      { isCorrect: null, points: 0, maxPoints: 0.25 },
      { isCorrect: false, points: 0.5, maxPoints: 1 },
    ]);
    expect(score).toEqual({
      points: 0.75,
      maxPoints: 1.75,
      scoreOn10: 4.29,
      correct: 1,
      total: 4,
    });
  });

  it("đề tiếng Anh 40 câu đúng hết được 10", () => {
    const results = Array.from({ length: 40 }, () =>
      gradeAnswer("mcq", "ENG", mcqKey("A"), { option: "A" }),
    );
    expect(scoreAttempt(results)).toMatchObject({
      points: 10,
      maxPoints: 10,
      scoreOn10: 10,
    });
  });

  it("lượt không có câu nào được 0", () => {
    expect(scoreAttempt([]).scoreOn10).toBe(0);
  });
});
