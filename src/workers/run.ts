// Phải nằm trên cùng: nạp .env trước khi lib/env đọc biến môi trường.
import "dotenv/config";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { terminateOcr } from "@/server/extraction/ocr";
import { PermanentJobError } from "@/server/jobs/errors";
import {
  MAX_ATTEMPTS,
  claimNextJob,
  completeJob,
  deferJobUntilTomorrow,
  failJob,
  type ClaimedJob,
} from "@/server/jobs/queue";
import { aiCallsToday } from "@/server/ai/budget";
import { REPORT_JOB_TYPE, generateReport } from "@/server/analysis/report";
import {
  addDeferredNotice,
  enrichDocument,
} from "@/server/pipeline/enrich-document";
import { extractDocument } from "@/server/pipeline/extract-document";
import { parseDocument } from "@/server/pipeline/parse-document";

const POLL_MS = 3000;
const MAX_MESSAGE_CHARS = 500;

const documentPayload = z.object({ documentId: z.uuid() });
const reportPayload = z.object({ userId: z.uuid() });

type Target =
  { kind: "document"; documentId: string } | { kind: "report"; userId: string };

let stopping = false;

function parseTarget(job: ClaimedJob): Target | null {
  if (job.type === REPORT_JOB_TYPE) {
    const parsed = reportPayload.safeParse(job.payload);
    return parsed.success
      ? { kind: "report", userId: parsed.data.userId }
      : null;
  }
  const parsed = documentPayload.safeParse(job.payload);
  return parsed.success
    ? { kind: "document", documentId: parsed.data.documentId }
    : null;
}

async function handle(
  job: ClaimedJob,
  target: Target,
): Promise<"complete" | "deferred"> {
  const env = getEnv();
  if (target.kind === "report") {
    await generateReport(target.userId, {
      apiKey: env.DEEPSEEK_API_KEY,
      model: env.DEEPSEEK_MODEL,
      dailyLimit: env.AI_DAILY_LIMIT,
    });
    return "complete";
  }
  const { documentId } = target;
  if (job.type === "extract") {
    await extractDocument(documentId);
    return "complete";
  }
  if (job.type === "parse") {
    // Job hiện tại đã nằm trong số đếm, nên chỉ hoãn khi vượt hẳn hạn mức.
    if ((await aiCallsToday()) > env.AI_DAILY_LIMIT) {
      await addDeferredNotice(documentId);
      return "deferred";
    }
    await parseDocument(documentId, {
      apiKey: env.DEEPSEEK_API_KEY,
      model: env.DEEPSEEK_MODEL,
    });
    return "complete";
  }
  if (job.type === "enrich") {
    const outcome = await enrichDocument(documentId, {
      apiKey: env.DEEPSEEK_API_KEY,
      model: env.DEEPSEEK_MODEL,
      dailyLimit: env.AI_DAILY_LIMIT,
    });
    return outcome === "deferred" ? "deferred" : "complete";
  }
  throw new PermanentJobError(`Loại job không hỗ trợ: ${job.type}`);
}

// Trả về false khi không có job để làm, để vòng lặp ngủ một lúc.
async function runOnce(): Promise<boolean> {
  const job = await claimNextJob();
  if (!job) return false;

  const target = parseTarget(job);
  if (!target) {
    await failJob(job, "Payload của job không hợp lệ.", { permanent: true });
    console.error(`[worker] job ${job.id} có payload sai, bỏ qua`);
    return true;
  }

  try {
    if ((await handle(job, target)) === "deferred") {
      await deferJobUntilTomorrow(job.id);
      console.log(
        `[worker] ${job.type} hoãn tới ngày mai: hết lượt AI (job ${job.id})`,
      );
      return true;
    }
    await completeJob(job.id);
    console.log(`[worker] ${job.type} xong (job ${job.id})`);
  } catch (err) {
    const message = (
      err instanceof Error ? err.message : "Lỗi không xác định"
    ).slice(0, MAX_MESSAGE_CHARS);
    const permanent =
      err instanceof PermanentJobError || job.attempts >= MAX_ATTEMPTS;
    const outcome = await failJob(job, message, { permanent });
    // Báo cáo lỗi chỉ cần lỗi trên job (trang phân tích đọc từ đó), không đụng tới đề.
    if (outcome === "failed" && target.kind === "document") {
      // Giải đề lỗi không làm hỏng đề: câu đã tách vẫn làm được, chỉ thiếu đáp án/lời giải ở các câu chưa giải.
      // updateMany: tài liệu có thể đã bị xoá trong lúc job chạy.
      await prisma.document.updateMany({
        where: { id: target.documentId },
        data:
          job.type === "enrich"
            ? { status: "ready", error: `Chưa giải được hết đề: ${message}` }
            : { status: "failed", error: message },
      });
    }
    console.error(
      `[worker] ${job.type} lỗi (job ${job.id}, lần ${job.attempts}, ${outcome}): ${message}`,
    );
  }
  return true;
}

async function main(): Promise<void> {
  process.on("SIGINT", () => {
    stopping = true;
  });
  process.on("SIGTERM", () => {
    stopping = true;
  });

  console.log("[worker] bắt đầu, đang chờ job");
  while (!stopping) {
    const worked = await runOnce().catch((err: unknown) => {
      // Lỗi DB tạm thời không được làm sập worker; ghi log rồi thử lại sau.
      console.error("[worker] lỗi vòng lặp:", err);
      return false;
    });
    if (!worked && !stopping) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }
  await terminateOcr();
  await prisma.$disconnect();
  console.log("[worker] đã dừng");
}

void main();
