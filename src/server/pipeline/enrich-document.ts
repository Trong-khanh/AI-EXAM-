import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { aiCallsToday } from "@/server/ai/budget";
import {
  requestCompletion,
  type DeepSeekRequest,
  type JsonCompletion,
} from "@/server/ai/deepseek";
import {
  ENRICH_PROMPT_VERSION,
  buildEnrichSystemPrompt,
  buildEnrichUserPrompt,
  normalizeAnswer,
  parseEnrichResponse,
  serializeExplanation,
  type EnrichQuestion,
} from "@/server/ai/enrich-prompt";
import { PermanentJobError } from "@/server/jobs/errors";
import { enqueueJob } from "@/server/jobs/queue";
import { keyText, shortAnswerMatches } from "@/server/practice/grade";

// Mỗi lần gọi AI giải vài câu: ít câu thì tốn nhiều lượt gọi, nhiều câu thì dễ vượt giới hạn token đầu ra.
export const ENRICH_BATCH_SIZE = 6;
const ENRICH_TIMEOUT_MS = 180_000;
// Gồm cả token suy luận: đo thật một lô 6 câu đọc hiểu dùng ~8.100 token (5.080 suy luận), nên 8.192 bị cắt.
const ENRICH_MAX_TOKENS = 16_384;

export type EnrichOptions = {
  apiKey: string | undefined;
  model: string;
  dailyLimit: number;
  requestCompletion?: (req: DeepSeekRequest) => Promise<JsonCompletion>;
};

export type EnrichOutcome = "done" | "more" | "deferred";

export const DEFERRED_NOTICE =
  "Tạm dừng giải đề: đã dùng hết lượt AI hôm nay, sẽ tự tiếp tục sau 0 giờ.";

const pendingSelect = {
  id: true,
  questionType: true,
  stem: true,
  options: true,
  reviewStatus: true,
  subject: { select: { code: true, nameVi: true } },
  answerKeys: {
    where: { source: { in: ["official", "user"] } },
    orderBy: { id: "asc" as const },
    take: 1,
    select: { correctOption: true, correctValue: true },
  },
} satisfies Prisma.QuestionSelect;

function pendingWhere(documentId: string, model: string) {
  return {
    documentId,
    reviewStatus: { not: "rejected" as const },
    explanations: { none: { model, promptVersion: ENRICH_PROMPT_VERSION } },
  } satisfies Prisma.QuestionWhereInput;
}

// Giải một lô câu chưa có lời giải của tài liệu. Còn câu thì xếp job enrich tiếp theo trong cùng transaction,
// hết câu thì chuyển tài liệu sang ready. Mỗi lượt chạy gọi AI đúng một lần để đếm hạn mức theo bảng jobs.
export async function enrichDocument(
  documentId: string,
  options: EnrichOptions,
): Promise<EnrichOutcome> {
  if (!options.apiKey) {
    throw new PermanentJobError("Chưa cấu hình DEEPSEEK_API_KEY trong .env.");
  }

  const batch = await prisma.question.findMany({
    where: pendingWhere(documentId, options.model),
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: ENRICH_BATCH_SIZE,
    select: pendingSelect,
  });
  if (batch.length === 0) {
    await prisma.$transaction((tx) => markReady(tx, documentId));
    return "done";
  }

  // Job hiện tại đã được tính trong số đếm, nên chỉ hoãn khi vượt hẳn hạn mức.
  if ((await aiCallsToday()) > options.dailyLimit) {
    await addDeferredNotice(documentId);
    return "deferred";
  }

  const questions: EnrichQuestion[] = batch.map((q, i) => ({
    index: i + 1,
    type: q.questionType,
    subject: q.subject.nameVi,
    stem: q.stem,
    options: q.options as EnrichQuestion["options"],
    officialAnswer: q.answerKeys[0]
      ? officialText(q.questionType, q.answerKeys[0])
      : null,
  }));

  const ask = options.requestCompletion ?? requestCompletion;
  const completion = await ask({
    apiKey: options.apiKey,
    model: options.model,
    system: buildEnrichSystemPrompt(),
    user: buildEnrichUserPrompt(questions),
    thinking: true,
    timeoutMs: ENRICH_TIMEOUT_MS,
    maxTokens: ENRICH_MAX_TOKENS,
    // Job đã có cơ chế thử lại riêng; thử lại bên trong nữa thì một lượt job có thể vượt thời hạn giữ job
    // (LEASE_MINUTES) và bị worker khác nhận trùng, đồng thời gọi AI nhiều lần mà hạn mức chỉ đếm một.
    maxAttempts: 1,
  });
  const items = parseEnrichResponse(completion.data);
  const byIndex = new Map(items.map((item) => [item.index, item]));
  const answered = batch.filter((_, i) => byIndex.has(i + 1));
  // Không câu nào dùng được là lỗi của lần gọi (job thử lại); bỏ sót vài câu thì lô sau giải tiếp.
  if (answered.length === 0) {
    throw new Error("AI không trả về lời giải hợp lệ cho câu nào trong lô.");
  }
  const share = completion.usage
    ? {
        inputTokens: Math.round(completion.usage.inputTokens / answered.length),
        outputTokens: Math.round(
          completion.usage.outputTokens / answered.length,
        ),
      }
    : null;

  return prisma.$transaction(async (tx) => {
    await clearDeferredNotice(tx, documentId);
    for (const [i, question] of batch.entries()) {
      const item = byIndex.get(i + 1);
      if (!item) continue;
      const aiAnswer = normalizeAnswer(
        question.questionType,
        item.answer,
        question.options as { label: string }[] | null,
      );
      await saveResult(tx, question, aiAnswer);
      await tx.aiExplanation.createMany({
        data: {
          questionId: question.id,
          model: options.model,
          promptVersion: ENRICH_PROMPT_VERSION,
          bodyMd: serializeExplanation(item.explanation),
          inputTokens: share?.inputTokens ?? null,
          outputTokens: share?.outputTokens ?? null,
        },
        // Job chạy lại sau khi đã ghi (worker chết trước khi đánh dấu done) không được tạo bản trùng.
        skipDuplicates: true,
      });
    }

    const remaining = await tx.question.count({
      where: pendingWhere(documentId, options.model),
    });
    if (remaining > 0) {
      await enqueueEnrichOnce(tx, documentId);
      return "more";
    }
    await markReady(tx, documentId);
    return "done";
  });
}

type Tx = Prisma.TransactionClient;
type PendingQuestion = Prisma.QuestionGetPayload<{
  select: typeof pendingSelect;
}>;

function officialText(
  type: PendingQuestion["questionType"],
  key: PendingQuestion["answerKeys"][number],
): string | null {
  return type === "mcq" ? key.correctOption : keyText(key);
}

// Đề có đáp án thì giữ nguyên, AI chỉ dùng để đối chiếu; đề không có đáp án thì lưu đáp án AI để chấm.
async function saveResult(
  tx: Tx,
  question: PendingQuestion,
  aiAnswer: string | null,
): Promise<void> {
  const official = question.answerKeys[0];
  if (official) {
    const expected = officialText(question.questionType, official);
    if (
      aiAnswer !== null &&
      expected !== null &&
      !sameAnswer(question, expected, aiAnswer)
    ) {
      // AI giải ra khác đáp án của đề: có thể đề bị đọc nhầm khi quét, đánh dấu cần xem lại.
      await flagForReview(tx, question.id);
    }
    return;
  }

  await tx.answerKey.deleteMany({
    where: { questionId: question.id, source: "ai" },
  });
  if (aiAnswer === null) {
    await flagForReview(tx, question.id);
    return;
  }
  await tx.answerKey.create({
    data: {
      questionId: question.id,
      source: "ai",
      verified: false,
      ...(question.questionType === "mcq"
        ? { correctOption: aiAnswer }
        : { correctValue: { text: aiAnswer } }),
    },
  });
}

function sameAnswer(
  question: PendingQuestion,
  expected: string,
  aiAnswer: string,
): boolean {
  if (question.questionType === "short_answer") {
    return shortAnswerMatches(expected, aiAnswer);
  }
  const normalized = normalizeAnswer(
    question.questionType,
    expected,
    question.options as { label: string }[] | null,
  );
  return normalized === aiAnswer;
}

// Lời gọi AI kéo dài vài phút; nếu trong lúc đó người dùng đã loại câu khỏi đề thì không đưa câu trở lại.
async function flagForReview(tx: Tx, questionId: string): Promise<void> {
  await tx.question.updateMany({
    where: { id: questionId, reviewStatus: { not: "rejected" } },
    data: { reviewStatus: "pending" },
  });
}

async function markReady(tx: Tx, documentId: string): Promise<void> {
  await clearDeferredNotice(tx, documentId);
  await tx.document.updateMany({
    where: { id: documentId, status: { not: "ready" } },
    data: { status: "ready" },
  });
}

// Chỉ xếp job khi tài liệu chưa có job enrich nào đang chờ: tránh hai chuỗi job song song cùng giải một đề
// (ví dụ job chạy lại sau khi worker chết, hoặc người dùng sửa nhiều câu liên tiếp).
export async function enqueueEnrichOnce(
  tx: Tx,
  documentId: string,
): Promise<void> {
  const waiting = await tx.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM jobs
    WHERE type = 'enrich' AND status = 'queued' AND payload->>'documentId' = ${documentId}
  `;
  if (Number(waiting[0]?.n ?? 0) === 0) {
    await enqueueJob(tx, "enrich", { documentId });
  }
}

// Ghi kèm thông báo vào error (giữ cảnh báo có sẵn như "thiếu câu"), không ghi trùng khi hoãn nhiều lần.
export async function addDeferredNotice(documentId: string): Promise<void> {
  await prisma.$executeRaw`
    UPDATE documents
    SET error = concat_ws(E'\n', error, ${DEFERRED_NOTICE}::text)
    WHERE id = ${documentId}::uuid AND position(${DEFERRED_NOTICE} IN coalesce(error, '')) = 0
  `;
}

async function clearDeferredNotice(tx: Tx, documentId: string): Promise<void> {
  await tx.$executeRaw`
    UPDATE documents
    SET error = nullif(
      btrim(regexp_replace(replace(error, ${DEFERRED_NOTICE}, ''), E'\n{2,}', E'\n', 'g'), E' \n'),
      ''
    )
    WHERE id = ${documentId}::uuid AND position(${DEFERRED_NOTICE} IN coalesce(error, '')) > 0
  `;
}
