import { describe, expect, it } from "vitest";
import {
  buildSubjectStats,
  findWeakTopics,
  ratioOf,
  type CatalogTopic,
  type StatRow,
} from "@/server/analysis/tally";

const ENG = 1;
const HIS = 2;
const subjects = [
  { id: ENG, nameVi: "Tiếng Anh" },
  { id: HIS, nameVi: "Lịch sử" },
];

// Cây nhỏ: Lớp 10 → Ngữ pháp → (Thì, Bị động); Kỹ năng chung → Đọc hiểu → Ý chính; Sử: Lớp 12 → KC → Chống Mỹ.
const topics: CatalogTopic[] = [
  { id: 1, subjectId: ENG, code: "L10", nameVi: "Lớp 10", parentId: null },
  { id: 2, subjectId: ENG, code: "L10.NP", nameVi: "Ngữ pháp", parentId: 1 },
  { id: 3, subjectId: ENG, code: "L10.NP.THI", nameVi: "Thì", parentId: 2 },
  { id: 4, subjectId: ENG, code: "L10.NP.BD", nameVi: "Bị động", parentId: 2 },
  { id: 5, subjectId: ENG, code: "CHUNG", nameVi: "Kỹ năng", parentId: null },
  { id: 6, subjectId: ENG, code: "CHUNG.DH", nameVi: "Đọc hiểu", parentId: 5 },
  {
    id: 7,
    subjectId: ENG,
    code: "CHUNG.DH.YC",
    nameVi: "Ý chính",
    parentId: 6,
  },
  { id: 8, subjectId: HIS, code: "L12", nameVi: "Lớp 12", parentId: null },
  { id: 9, subjectId: HIS, code: "L12.KC", nameVi: "Kháng chiến", parentId: 8 },
  {
    id: 10,
    subjectId: HIS,
    code: "L12.KC.MY",
    nameVi: "Chống Mỹ",
    parentId: 9,
  },
];

const row = (
  subjectId: number,
  topicId: number | null,
  isCorrect: boolean,
  count: number,
  questionType: StatRow["questionType"] = "mcq",
): StatRow => ({ subjectId, topicId, questionType, isCorrect, count });

describe("buildSubjectStats", () => {
  it("cộng dồn từ chủ đề lên Phần và Lớp, bỏ nhánh không có câu", () => {
    const [eng] = buildSubjectStats(
      [row(ENG, 3, true, 2), row(ENG, 3, false, 1), row(ENG, 4, true, 1)],
      subjects,
      topics,
    );
    expect(eng.tally).toEqual({ correct: 3, total: 4, earned: 0.75, max: 1 });
    expect(eng.children.map((n) => n.code)).toEqual(["L10"]);
    const grammar = eng.children[0].children[0];
    expect(grammar.tally).toEqual({
      correct: 3,
      total: 4,
      earned: 0.75,
      max: 1,
    });
    expect(grammar.children.map((n) => [n.code, n.tally.total])).toEqual([
      ["L10.NP.THI", 3],
      ["L10.NP.BD", 1],
    ]);
  });

  it("câu chưa có chủ đề hoặc gắn chủ đề của môn khác vào mục chưa phân loại", () => {
    const [eng] = buildSubjectStats(
      [row(ENG, null, true, 2), row(ENG, 10, false, 1), row(ENG, 3, true, 1)],
      subjects,
      topics,
    );
    expect(eng.unclassified).toEqual({
      correct: 2,
      total: 3,
      earned: 0.5,
      max: 0.75,
    });
    expect(eng.tally.total).toBe(4);
    expect(eng.children.map((n) => n.code)).toEqual(["L10"]);
  });

  it("tách theo môn và tính điểm theo loại câu", () => {
    const stats = buildSubjectStats(
      [
        row(HIS, 10, true, 1, "true_false_group"),
        row(HIS, 10, false, 2, "mcq"),
        row(ENG, 7, true, 1, "short_answer"),
      ],
      subjects,
      topics,
    );
    expect(stats.map((s) => s.nameVi)).toEqual(["Tiếng Anh", "Lịch sử"]);
    // Đúng/sai tối đa 1 điểm, trắc nghiệm 0,25: 1 / (1 + 0,5).
    expect(stats[1].tally).toEqual({
      correct: 1,
      total: 3,
      earned: 1,
      max: 1.5,
    });
    expect(ratioOf(stats[1].tally)).toBeCloseTo(2 / 3);
  });

  it("không có dòng nào thì trả về rỗng", () => {
    expect(buildSubjectStats([], subjects, topics)).toEqual([]);
  });
});

describe("findWeakTopics", () => {
  it("chỉ lấy chủ đề dưới 60% có ít nhất 3 câu, yếu nhất đứng đầu", () => {
    const stats = buildSubjectStats(
      [
        // Thì: 1/3 → yếu.
        row(ENG, 3, true, 1),
        row(ENG, 3, false, 2),
        // Bị động: 0/2 → chưa đủ câu.
        row(ENG, 4, false, 2),
        // Ý chính: 3/5 = 60% → không yếu (ngưỡng là dưới 60%).
        row(ENG, 7, true, 3),
        row(ENG, 7, false, 2),
        // Chống Mỹ: 0/4 → yếu nhất.
        row(HIS, 10, false, 4),
        // Chưa phân loại không bao giờ là chủ đề yếu.
        row(ENG, null, false, 5),
      ],
      subjects,
      topics,
    );
    const weak = findWeakTopics(stats);
    expect(weak.map((w) => w.code)).toEqual(["L12.KC.MY", "L10.NP.THI"]);
    expect(weak[0]).toMatchObject({
      subjectId: HIS,
      path: ["Lớp 12", "Kháng chiến", "Chống Mỹ"],
      ratio: 0,
    });
    expect(weak[1].ratio).toBeCloseTo(1 / 3);
  });

  it("tính theo tỉ lệ điểm, không theo số câu đúng", () => {
    // 1 câu đúng/sai đúng (1 điểm) + 2 trắc nghiệm sai (0,5): 1/3 câu đúng nhưng 67% điểm → không yếu.
    const stats = buildSubjectStats(
      [row(ENG, 3, true, 1, "true_false_group"), row(ENG, 3, false, 2, "mcq")],
      subjects,
      topics,
    );
    expect(findWeakTopics(stats)).toEqual([]);
  });
});
