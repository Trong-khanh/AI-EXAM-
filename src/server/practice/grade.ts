import type { UserAnswer } from "./answer-schema";

export type QuestionType = "mcq" | "true_false_group" | "short_answer";

export type AnswerKeyValue = {
  correctOption: string | null;
  correctValue: unknown;
};

export type GradeResult = {
  // null: chưa có đáp án dùng được để chấm.
  isCorrect: boolean | null;
  points: number;
  maxPoints: number;
};

// Thang điểm theo cấu trúc đề THPT từ 2025: trắc nghiệm 0,25; đúng/sai 4 ý tối đa 1 điểm;
// trả lời ngắn 0,5 với Toán và 0,25 với các môn khác. Đề 2027 chưa công bố nên gom về một chỗ để dễ đổi.
const MCQ_POINTS = 0.25;
const TRUE_FALSE_ITEMS = 4;
// Điểm theo số ý đúng: 1 ý 0,1; 2 ý 0,25; 3 ý 0,5; 4 ý 1.
const TRUE_FALSE_POINTS = [0, 0.1, 0.25, 0.5, 1];
const SHORT_ANSWER_POINTS: Record<string, number> = { MATH: 0.5 };
const DEFAULT_SHORT_ANSWER_POINTS = 0.25;

export function maxPointsFor(type: QuestionType, subjectCode: string): number {
  if (type === "mcq") return MCQ_POINTS;
  if (type === "true_false_group") return TRUE_FALSE_POINTS[TRUE_FALSE_ITEMS];
  return SHORT_ANSWER_POINTS[subjectCode] ?? DEFAULT_SHORT_ANSWER_POINTS;
}

export function keyText(key: AnswerKeyValue): string | null {
  const value = key.correctValue;
  if (typeof value === "object" && value !== null && "text" in value) {
    const text = String(value.text).trim();
    return text === "" ? null : text;
  }
  return null;
}

const TF_TOKEN = /đúng|sai|true|false|đ|s|t|f/g;
const TF_LABEL = /(^|[\s,;])[a-d]\s*[).:]/g;

// Đáp án đúng/sai được lưu dạng chữ tự do ("ĐSĐS", "a) Đúng b) Sai ..."). Trả null nếu không đọc chắc chắn được đủ 4 ý.
export function parseTrueFalseKey(text: string): boolean[] | null {
  const normalized = text.normalize("NFC").toLowerCase().replace(TF_LABEL, " ");
  const tokens = normalized.match(TF_TOKEN) ?? [];
  const leftover = normalized.replace(TF_TOKEN, "").replace(/[\s,;.\-/|]/g, "");
  if (leftover !== "" || tokens.length !== TRUE_FALSE_ITEMS) return null;
  return tokens.map(
    (t) => t === "đúng" || t === "true" || t === "đ" || t === "t",
  );
}

function normalizeText(text: string): string {
  return text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

function asNumber(text: string): number | null {
  const candidate = text.replace(/\s/g, "").replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(candidate)) return null;
  return Number(candidate);
}

export function shortAnswerMatches(expected: string, given: string): boolean {
  const a = normalizeText(expected);
  const b = normalizeText(given);
  if (a === "" || b === "") return false;
  const na = asNumber(a);
  const nb = asNumber(b);
  if (na !== null && nb !== null) return Math.abs(na - nb) < 1e-9;
  return a === b;
}

// Câu không có đáp án dùng được hoặc bỏ trống đều được 0 điểm nhưng vẫn tính vào điểm tối đa, như khi thi thật.
export function gradeAnswer(
  type: QuestionType,
  subjectCode: string,
  key: AnswerKeyValue | null,
  answer: UserAnswer | null,
): GradeResult {
  const maxPoints = maxPointsFor(type, subjectCode);
  const ungraded: GradeResult = { isCorrect: null, points: 0, maxPoints };
  if (!key) return ungraded;

  if (type === "mcq") {
    const correct = key.correctOption?.trim().toUpperCase();
    if (!correct) return ungraded;
    const given =
      answer && "option" in answer ? answer.option.trim().toUpperCase() : "";
    const isCorrect = given !== "" && given === correct;
    return { isCorrect, points: isCorrect ? maxPoints : 0, maxPoints };
  }

  const text = keyText(key);
  if (text === null) return ungraded;

  if (type === "true_false_group") {
    const expected = parseTrueFalseKey(text);
    if (!expected) return ungraded;
    const items = answer && "items" in answer ? answer.items : [];
    const correctCount = expected.filter(
      (value, i) => items[i] !== undefined && items[i] === value,
    ).length;
    return {
      isCorrect: correctCount === TRUE_FALSE_ITEMS,
      points: TRUE_FALSE_POINTS[correctCount],
      maxPoints,
    };
  }

  const given = answer && "text" in answer ? answer.text : "";
  const isCorrect = shortAnswerMatches(text, given);
  return { isCorrect, points: isCorrect ? maxPoints : 0, maxPoints };
}

export type AttemptScore = {
  points: number;
  maxPoints: number;
  // Quy về thang 10 để so sánh được giữa các lượt có số câu khác nhau.
  scoreOn10: number;
  correct: number;
  total: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function scoreAttempt(results: GradeResult[]): AttemptScore {
  const points = results.reduce((sum, r) => sum + r.points, 0);
  const maxPoints = results.reduce((sum, r) => sum + r.maxPoints, 0);
  return {
    points: round2(points),
    maxPoints: round2(maxPoints),
    scoreOn10: maxPoints === 0 ? 0 : round2((points / maxPoints) * 10),
    correct: results.filter((r) => r.isCorrect === true).length,
    total: results.length,
  };
}
