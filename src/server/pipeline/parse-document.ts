import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { requestJson, type DeepSeekRequest } from "@/server/ai/deepseek";
import { PermanentJobError } from "@/server/jobs/errors";
import { enqueueJob } from "@/server/jobs/queue";
import {
  chunkPages,
  dropAnswers,
  hasAnswerKey,
  splitBatch,
  type BatchResult,
  type ParsedQuestion,
} from "@/server/parsing/normalize";
import { buildParsePrompt } from "@/server/parsing/prompt";
import { checkQuality, describeMissing } from "@/server/parsing/quality";

// Môn mặc định khi AI không xác định được. Ưu tiên Tiếng Anh vì đó là môn MVP; người dùng sửa ở trang xem đề.
const FALLBACK_SUBJECT_CODE = "ENG";
// Một đề cả đoạn văn lẫn 40 câu cần nhiều hơn 8.192 token đầu ra; model chấp nhận 16.384 (đã thử thật).
const PARSE_MAX_TOKENS = 16_384;

export type ParseOptions = {
  apiKey: string | undefined;
  model: string;
  requestJson?: (req: DeepSeekRequest) => Promise<unknown>;
};

// Tách câu hỏi từ các trang đã trích rồi xếp job enrich để AI giải và viết lời giải.
// Không cần người duyệt: câu đạt kiểm tra tự động là approved, câu nghi ngờ là pending (vẫn làm được, có cảnh báo),
// câu không đọc được là rejected (không vào đề, vẫn xem được ở trang xem đề).
export async function parseDocument(
  documentId: string,
  options: ParseOptions,
): Promise<void> {
  if (!options.apiKey) {
    throw new PermanentJobError("Chưa cấu hình DEEPSEEK_API_KEY trong .env.");
  }
  const ask = options.requestJson ?? requestJson;

  // Chạy lại job không được tạo câu trùng: câu và job enrich được ghi cùng transaction, nên đã có câu là đã xong.
  const existing = await prisma.question.count({ where: { documentId } });
  if (existing > 0) return;

  const subjects = await prisma.subject.findMany({
    select: { id: true, code: true },
  });
  const subjectIdByCode = new Map(subjects.map((s) => [s.code, s.id]));
  const fallbackId = subjectIdByCode.get(FALLBACK_SUBJECT_CODE);
  if (fallbackId === undefined) {
    throw new PermanentJobError(
      `Thiếu môn ${FALLBACK_SUBJECT_CODE} trong DB; chạy npm run db:seed.`,
    );
  }

  const pages = await prisma.documentPage.findMany({
    where: { documentId },
    orderBy: { pageNo: "asc" },
    select: { pageNo: true, rawText: true },
  });
  const { system } = buildParsePrompt([...subjectIdByCode.keys()]);

  // Gọi hết mọi chunk trước khi ghi DB: nếu chunk sau lỗi, job retry từ đầu mà không để lại kết quả dở dang.
  const batches: BatchResult[] = [];
  for (const chunk of chunkPages(pages)) {
    const payload = await ask({
      apiKey: options.apiKey,
      model: options.model,
      system,
      user: chunk.text,
      maxTokens: PARSE_MAX_TOKENS,
    });
    const batch = splitBatch(payload);
    batches.push(hasAnswerKey(chunk.text) ? batch : dropAnswers(batch));
  }

  const valid = inExamOrder(batches.flatMap((b) => b.valid));
  const quality = checkQuality(valid);

  await prisma.$transaction(
    async (tx) => {
      for (const [i, question] of valid.entries()) {
        await createQuestion(tx, {
          documentId,
          question,
          subjectId:
            subjectIdByCode.get(question.subjectCode ?? "") ?? fallbackId,
          reviewStatus: quality.flags[i].length === 0 ? "approved" : "pending",
        });
      }
      for (const batch of batches) {
        for (const item of batch.invalid) {
          await tx.question.create({
            data: {
              subjectId: fallbackId,
              documentId,
              questionType: "short_answer",
              stem: item.raw,
              options: Prisma.JsonNull,
              origin: "upload",
              reviewStatus: "rejected",
            },
          });
        }
      }
      // Tài liệu giữ trạng thái parsing tới khi job enrich giải xong; đề chưa giải xong thì chưa chấm được.
      await tx.document.update({
        where: { id: documentId },
        data: { error: describeMissing(quality.missingNumbers) },
      });
      await enqueueJob(tx, "enrich", { documentId });
    },
    // Đề 40+ câu là 40+ lệnh create tuần tự; quá mặc định 5 giây thì rollback và job tách câu gọi AI lại.
    { timeout: 30_000 },
  );
}

// AI đôi khi trả câu lệch thứ tự (câu 36 trước câu 35). Thứ tự ghi DB là thứ tự hiển thị, nên sắp các câu có số
// theo số in trong đề vào đúng các vị trí của chúng; câu không có số giữ nguyên vị trí.
export function inExamOrder(questions: ParsedQuestion[]): ParsedQuestion[] {
  const numbered = questions
    .filter((q) => q.number != null)
    .sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  let next = 0;
  return questions.map((q) => (q.number != null ? numbered[next++] : q));
}

type Tx = Prisma.TransactionClient;

async function createQuestion(
  tx: Tx,
  input: {
    documentId: string;
    question: ParsedQuestion;
    subjectId: number;
    reviewStatus: "approved" | "pending";
  },
): Promise<void> {
  const { question, documentId, subjectId, reviewStatus } = input;
  const answer = question.answer;
  await tx.question.create({
    data: {
      subjectId,
      documentId,
      questionType: question.type,
      stem: question.stem,
      options: question.options ?? Prisma.JsonNull,
      origin: "upload",
      reviewStatus,
      answerKeys:
        answer === null
          ? undefined
          : {
              create: {
                // Đáp án in trong chính đề thi: tin ngay, không cần người duyệt, và AI không được ghi đè.
                source: "official",
                verified: true,
                ...(question.type === "mcq"
                  ? { correctOption: answer.toUpperCase() }
                  : { correctValue: { text: answer } }),
              },
            },
    },
  });
}
