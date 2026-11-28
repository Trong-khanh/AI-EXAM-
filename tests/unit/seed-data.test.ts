import { describe, expect, it } from "vitest";
import { subjects, topics } from "../../prisma/seed-data";

describe("dữ liệu seed", () => {
  it("mã môn không trùng và tiếng Anh có mặt", () => {
    const codes = subjects.map((s) => s.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toContain("ENG");
  });

  it("chủ đề cha tồn tại trong cùng môn", () => {
    for (const topic of topics.filter((t) => t.parentCode)) {
      const parent = topics.find(
        (t) =>
          t.subjectCode === topic.subjectCode && t.code === topic.parentCode,
      );
      expect(parent, `cha của ${topic.code}`).toBeDefined();
    }
  });

  it("mỗi chủ đề thuộc một môn đã khai báo", () => {
    const codes = new Set(subjects.map((s) => s.code));
    for (const topic of topics) {
      expect(codes.has(topic.subjectCode), topic.code).toBe(true);
    }
  });
});
