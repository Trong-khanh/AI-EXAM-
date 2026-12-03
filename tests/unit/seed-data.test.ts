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

  it("mã chủ đề không trùng trong cùng môn", () => {
    const keys = topics.map((t) => `${t.subjectCode}:${t.code}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("chủ đề cha đứng trước chủ đề con, để seed lấy được id cha", () => {
    const seen = new Set<string>();
    for (const topic of topics) {
      if (topic.parentCode) {
        expect(
          seen.has(`${topic.subjectCode}:${topic.parentCode}`),
          topic.code,
        ).toBe(true);
        expect(topic.code.startsWith(`${topic.parentCode}.`), topic.code).toBe(
          true,
        );
      }
      seen.add(`${topic.subjectCode}:${topic.code}`);
    }
  });

  it("Anh, Sử, Địa có cây Lớp → Phần → Chủ đề, lá luôn ở tầng 3", () => {
    for (const subjectCode of ["ENG", "HIS", "GEO"]) {
      const own = topics.filter((t) => t.subjectCode === subjectCode);
      const parents = new Set(own.map((t) => t.parentCode));
      const leaves = own.filter((t) => !parents.has(t.code));
      expect(leaves.length, subjectCode).toBeGreaterThan(10);
      for (const t of leaves) {
        expect(t.code.split(".").length, t.code).toBe(3);
      }
      for (const t of own.filter((t) => !t.parentCode)) {
        expect(t.code, subjectCode).toMatch(/^(L10|L11|L12|CHUNG)$/);
      }
    }
  });

  it("mỗi chủ đề thuộc một môn đã khai báo", () => {
    const codes = new Set(subjects.map((s) => s.code));
    for (const topic of topics) {
      expect(codes.has(topic.subjectCode), topic.code).toBe(true);
    }
  });
});
