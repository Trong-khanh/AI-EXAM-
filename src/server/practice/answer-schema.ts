import { z } from "zod";

export const mcqAnswerSchema = z.object({
  option: z.string().trim().min(1).max(4),
});
export const trueFalseAnswerSchema = z.object({
  items: z.array(z.boolean().nullable()).length(4),
});
export const shortAnswerSchema = z.object({
  text: z.string().max(200),
});

export const userAnswerSchema = z.union([
  mcqAnswerSchema,
  trueFalseAnswerSchema,
  shortAnswerSchema,
]);

export type UserAnswer = z.infer<typeof userAnswerSchema>;

const SCHEMA_BY_TYPE = {
  mcq: mcqAnswerSchema,
  true_false_group: trueFalseAnswerSchema,
  short_answer: shortAnswerSchema,
} as const;

// Dữ liệu cũ trong DB hoặc từ client phải đúng dạng của loại câu; sai dạng coi như chưa trả lời.
export function readUserAnswer(
  type: keyof typeof SCHEMA_BY_TYPE,
  value: unknown,
): UserAnswer | null {
  const parsed = SCHEMA_BY_TYPE[type].safeParse(value);
  return parsed.success ? parsed.data : null;
}
