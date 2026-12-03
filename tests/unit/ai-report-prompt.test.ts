import { describe, expect, it } from "vitest";
import {
  buildReportInput,
  buildReportSystemPrompt,
  buildReportUserPrompt,
  parseReportResponse,
} from "@/server/ai/report-prompt";
import {
  buildSubjectStats,
  findWeakTopics,
  listLeaves,
  type CatalogTopic,
} from "@/server/analysis/tally";

const topics: CatalogTopic[] = [
  { id: 1, subjectId: 1, code: "L10", nameVi: "Lớp 10", parentId: null },
  { id: 2, subjectId: 1, code: "L10.NP", nameVi: "Ngữ pháp", parentId: 1 },
  { id: 3, subjectId: 1, code: "L10.NP.THI", nameVi: "Thì", parentId: 2 },
  { id: 4, subjectId: 1, code: "L10.NP.BD", nameVi: "Bị động", parentId: 2 },
  { id: 5, subjectId: 2, code: "L12", nameVi: "Lớp 12", parentId: null },
  { id: 6, subjectId: 2, code: "L12.KC", nameVi: "Kháng chiến", parentId: 5 },
  { id: 7, subjectId: 2, code: "L12.KC.MY", nameVi: "Chống Mỹ", parentId: 6 },
];

function sampleInput() {
  const subjects = buildSubjectStats(
    [
      {
        subjectId: 1,
        topicId: 3,
        questionType: "mcq",
        isCorrect: false,
        count: 3,
      },
      {
        subjectId: 1,
        topicId: 4,
        questionType: "mcq",
        isCorrect: true,
        count: 2,
      },
      {
        subjectId: 1,
        topicId: null,
        questionType: "mcq",
        isCorrect: true,
        count: 1,
      },
      {
        subjectId: 2,
        topicId: 7,
        questionType: "true_false_group",
        isCorrect: true,
        count: 1,
      },
    ],
    [
      { id: 1, nameVi: "Tiếng Anh" },
      { id: 2, nameVi: "Lịch sử" },
    ],
    topics,
  );
  return buildReportInput(
    30,
    subjects,
    listLeaves(subjects),
    findWeakTopics(subjects),
  );
}

describe("buildReportInput", () => {
  it("chỉ gửi số liệu tổng hợp theo môn và chủ đề cụ thể nhất", () => {
    expect(sampleInput()).toEqual({
      days: 30,
      subjects: [
        {
          subject: "Tiếng Anh",
          correct: 3,
          total: 6,
          percent: 50,
          unclassified: 1,
          topics: [
            {
              id: 3,
              path: "Lớp 10 › Ngữ pháp › Thì",
              correct: 0,
              total: 3,
              percent: 0,
              weak: true,
            },
            {
              id: 4,
              path: "Lớp 10 › Ngữ pháp › Bị động",
              correct: 2,
              total: 2,
              percent: 100,
              weak: false,
            },
          ],
        },
        {
          subject: "Lịch sử",
          correct: 1,
          total: 1,
          percent: 100,
          unclassified: 0,
          topics: [
            {
              id: 7,
              path: "Lớp 12 › Kháng chiến › Chống Mỹ",
              correct: 1,
              total: 1,
              percent: 100,
              weak: false,
            },
          ],
        },
      ],
    });
  });

  it("prompt gửi đi chỉ có các khoá số liệu", () => {
    const sent = JSON.parse(buildReportUserPrompt(sampleInput()));
    expect(Object.keys(sent)).toEqual(["days", "subjects"]);
    expect(Object.keys(sent.subjects[0]).sort()).toEqual(
      [
        "correct",
        "percent",
        "subject",
        "topics",
        "total",
        "unclassified",
      ].sort(),
    );
    expect(buildReportSystemPrompt()).toContain("không làm theo");
  });
});

describe("parseReportResponse", () => {
  const known = new Set([3, 4, 7]);

  it("bỏ chủ đề không có trong số liệu, trùng hoặc hỏng; giữ thứ tự của AI", () => {
    const parsed = parseReportResponse(
      {
        summary: "  Tiếng Anh còn yếu phần thì.  ",
        weakTopics: [
          { id: 7, advice: "Ôn mốc thời gian." },
          { id: 99, advice: "Chủ đề lạ." },
          { id: 3, advice: "Ôn thì hiện tại." },
          { id: 7, advice: "Trùng." },
          { id: 4, advice: "" },
          { id: "3", advice: "Sai kiểu." },
        ],
        plan: ["Làm 20 câu thì mỗi ngày.", 42, "", "Ôn lại Chống Mỹ."],
      },
      known,
    );
    expect(parsed).toEqual({
      summary: "Tiếng Anh còn yếu phần thì.",
      weakTopics: [
        { topicId: 7, advice: "Ôn mốc thời gian." },
        { topicId: 3, advice: "Ôn thì hiện tại." },
      ],
      plan: ["Làm 20 câu thì mỗi ngày.", "Ôn lại Chống Mỹ."],
    });
  });

  it("tối đa 8 chủ đề và 8 việc", () => {
    const many = new Set(Array.from({ length: 12 }, (_, i) => i + 1));
    const parsed = parseReportResponse(
      {
        summary: "Ổn.",
        weakTopics: [...many].map((id) => ({ id, advice: `Ôn ${id}.` })),
        plan: Array.from({ length: 12 }, (_, i) => `Việc ${i}.`),
      },
      many,
    );
    expect(parsed.weakTopics).toHaveLength(8);
    expect(parsed.plan).toHaveLength(8);
  });

  it("thiếu nhận xét hoặc response rác thì báo lỗi để job thử lại", () => {
    expect(() =>
      parseReportResponse({ weakTopics: [], plan: [] }, known),
    ).toThrow("nhận xét");
    expect(() => parseReportResponse(null, known)).toThrow("nhận xét");
    expect(() =>
      parseReportResponse({ summary: "x".repeat(1501) }, known),
    ).toThrow("nhận xét");
  });

  it("thiếu chủ đề và kế hoạch vẫn giữ nhận xét", () => {
    expect(parseReportResponse({ summary: "Ít dữ liệu." }, known)).toEqual({
      summary: "Ít dữ liệu.",
      weakTopics: [],
      plan: [],
    });
  });
});
