import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { requestJson, type DeepSeekRequest } from "@/server/ai/deepseek";
import { PermanentJobError } from "@/server/jobs/errors";
import {
  chunkPages,
  dropAnswers,
  hasAnswerKey,
  splitBatch,
  type BatchResult,
  type ParsedQuestion,
} from "@/server/parsing/normalize";
import { buildParsePrompt } from "@/server/parsing/prompt";

// Môn mặc định khi AI không xác định được. Ưu tiên Tiếng Anh vì đó là môn MVP; người dùng sửa ở màn hình review.
const FALLBACK_SUBJECT_CODE = "ENG";

export type ParseOptions = {
  apiKey: string | undefined;
  model: string;
  requestJson?: (req: DeepSeekRequest) => Promise<unknown>;
};

// Tách câu hỏi từ các trang đã trích; mọi câu được ghi với review_status = pending.
export async function parseDocument(
  documentId: string,
  options: ParseOptions,
): Promise<void> {
  if (!options.apiKey) {
    throw new PermanentJobError("Chưa cấu hình DEEPSEEK_API_KEY trong .env.");
  }
  const ask = options.requestJson ?? requestJson;

  // Chạy lại job không được tạo câu trùng: nếu đã có câu từ tài liệu này thì coi như xong.
  const existing = await prisma.question.count({ where: { documentId } });
  if (existing > 0) {
    await prisma.document.update({
      where: { id: documentId },
      data: { status: "ready" },
    });
    return;
  }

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
    });
    const batch = splitBatch(payload);
    batches.push(hasAnswerKey(chunk.text) ? batch : dropAnswers(batch));
  }

  await prisma.$transaction(async (tx) => {
    for (const batch of batches) {
      for (const question of batch.valid) {
        await createQuestion(tx, {
          documentId,
          question,
          subjectId:
            subjectIdByCode.get(question.subjectCode ?? "") ?? fallbackId,
        });
      }
      for (const item of batch.invalid) {
        await tx.question.create({
          data: {
            subjectId: fallbackId,
            documentId,
            questionType: "short_answer",
            stem: item.raw,
            options: Prisma.JsonNull,
            origin: "upload",
            reviewStatus: "pending",
          },
        });
      }
    }
    await tx.document.update({
      where: { id: documentId },
      data: { status: "ready" },
    });
  });
}

type Tx = Prisma.TransactionClient;

async function createQuestion(
  tx: Tx,
  input: { documentId: string; question: ParsedQuestion; subjectId: number },
): Promise<void> {
  const { question, documentId, subjectId } = input;
  const answer = question.answer;
  await tx.question.create({
    data: {
      subjectId,
      documentId,
      questionType: question.type,
      stem: question.stem,
      options: question.options ?? Prisma.JsonNull,
      origin: "upload",
      reviewStatus: "pending",
      answerKeys:
        answer === null
          ? undefined
          : {
              create: {
                // Đáp án lấy từ chính đề thi (source official) nhưng vẫn verified = false cho tới khi người dùng duyệt.
                source: "official",
                verified: false,
                ...(question.type === "mcq"
                  ? { correctOption: answer.toUpperCase() }
                  : { correctValue: { text: answer } }),
              },
            },
    },
  });
}
