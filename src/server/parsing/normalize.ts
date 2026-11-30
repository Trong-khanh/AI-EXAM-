import { z } from "zod";
import { composeStem } from "@/lib/passage";

export const QUESTION_TYPES = [
  "mcq",
  "true_false_group",
  "short_answer",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

// Đủ lớn để một đề THPT thông thường (đo thật: đề 40 câu ~20.000 ký tự) đi trọn một lần gọi: chia đoạn thì
// bài đọc có thể nằm ở đoạn khác với câu hỏi của nó. Đầu ra tương ứng nằm trong PARSE_MAX_TOKENS.
export const CHUNK_CHARS = 32_000;

export type PageText = { pageNo: number; rawText: string };
export type TextChunk = { text: string; firstPage: number; lastPage: number };

// Gom trang theo thứ tự, không cắt giữa trang. Một trang dài hơn ngưỡng vẫn thành một chunk riêng.
export function chunkPages(
  pages: PageText[],
  budget = CHUNK_CHARS,
): TextChunk[] {
  const chunks: TextChunk[] = [];
  let current: TextChunk | null = null;
  for (const page of pages) {
    const text = page.rawText.trim();
    if (!text) continue;
    if (current && current.text.length + text.length + 2 > budget) {
      chunks.push(current);
      current = null;
    }
    if (!current) {
      current = { text, firstPage: page.pageNo, lastPage: page.pageNo };
    } else {
      current = {
        text: `${current.text}\n\n${text}`,
        firstPage: current.firstPage,
        lastPage: page.pageNo,
      };
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

const optionSchema = z.object({
  label: z.string().trim().min(1).max(4),
  text: z.string().trim().min(1).max(2000),
});

export const parsedQuestionSchema = z
  .object({
    subjectCode: z.string().trim().min(1).max(10).nullable(),
    // Số câu in trong đề, dùng để phát hiện câu bị thiếu khi tách.
    number: z.number().int().positive().max(500).nullable().optional(),
    // Mã đoạn văn dùng chung trong mảng passages; câu cần đọc đoạn văn mới trả lời được thì phải có.
    passageId: z.string().trim().min(1).max(20).nullable().optional(),
    type: z.enum(QUESTION_TYPES),
    stem: z.string().trim().min(1).max(8000),
    options: z.array(optionSchema).max(10).nullable(),
    answer: z.string().trim().min(1).max(2000).nullable(),
  })
  .refine((q) => q.type !== "mcq" || (q.options?.length ?? 0) >= 2, {
    message: "Câu trắc nghiệm phải có ít nhất 2 lựa chọn",
    path: ["options"],
  });

export type ParsedQuestion = z.infer<typeof parsedQuestionSchema>;

export type BatchResult = {
  valid: ParsedQuestion[];
  // Giữ nguyên phần thô của các câu không qua validate để người dùng sửa ở màn hình review.
  invalid: { raw: string }[];
};

const passageSchema = z.object({
  id: z.string().trim().min(1).max(20),
  text: z.string().trim().min(1).max(20000),
});

// AI trả mỗi đoạn văn một lần (lặp lại theo từng câu sẽ vượt giới hạn token); ghép lại vào stem ở đây.
function readPassages(payload: unknown): Map<string, string> {
  const list = (payload as { passages?: unknown } | null)?.passages;
  const map = new Map<string, string>();
  if (!Array.isArray(list)) return map;
  for (const item of list) {
    const parsed = passageSchema.safeParse(item);
    if (parsed.success) map.set(parsed.data.id, parsed.data.text);
  }
  return map;
}

// Validate từng câu riêng: một câu lỗi không làm mất cả chunk.
export function splitBatch(payload: unknown): BatchResult {
  const passages = readPassages(payload);
  const list = (payload as { questions?: unknown } | null)?.questions;
  // Thiếu mảng là response hỏng, không phải "không có câu nào"; ném lỗi để job thử lại thay vì âm thầm bỏ chunk.
  if (!Array.isArray(list)) {
    throw new Error("Response của DeepSeek thiếu mảng questions");
  }
  const result: BatchResult = { valid: [], invalid: [] };
  for (const item of list) {
    const parsed = parsedQuestionSchema.safeParse(item);
    if (parsed.success) {
      const passage = parsed.data.passageId
        ? passages.get(parsed.data.passageId)
        : undefined;
      result.valid.push({
        ...parsed.data,
        stem: composeStem(passage, parsed.data.stem),
      });
    } else {
      result.invalid.push({ raw: rawText(item) });
    }
  }
  return result;
}

// Đáp án chỉ được tin khi văn bản thật sự có khu vực đáp án. Không có dấu hiệu này thì
// mọi đáp án AI trả về là tự suy ra, không phải của đề, nên bỏ đi.
const ANSWER_MARKER = /đáp\s*án|answer\s*key|answers?\s*:/i;

export function hasAnswerKey(text: string): boolean {
  return ANSWER_MARKER.test(text);
}

export function dropAnswers(batch: BatchResult): BatchResult {
  return {
    valid: batch.valid.map((q) => ({ ...q, answer: null })),
    invalid: batch.invalid,
  };
}

function rawText(item: unknown): string {
  if (typeof item === "object" && item !== null && "stem" in item) {
    const stem = (item as { stem: unknown }).stem;
    if (typeof stem === "string" && stem.trim())
      return stem.trim().slice(0, 8000);
  }
  return JSON.stringify(item).slice(0, 8000);
}
