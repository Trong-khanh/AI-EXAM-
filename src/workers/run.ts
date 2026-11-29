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
  failJob,
  type ClaimedJob,
} from "@/server/jobs/queue";
import { extractDocument } from "@/server/pipeline/extract-document";
import { parseDocument } from "@/server/pipeline/parse-document";

const POLL_MS = 3000;
const MAX_MESSAGE_CHARS = 500;

const payloadSchema = z.object({ documentId: z.uuid() });

let stopping = false;

async function handle(job: ClaimedJob, documentId: string): Promise<void> {
  if (job.type === "extract") {
    return extractDocument(documentId);
  }
  if (job.type === "parse") {
    const env = getEnv();
    return parseDocument(documentId, {
      apiKey: env.DEEPSEEK_API_KEY,
      model: env.DEEPSEEK_MODEL,
    });
  }
  throw new PermanentJobError(`Loại job không hỗ trợ: ${job.type}`);
}

// Trả về false khi không có job để làm, để vòng lặp ngủ một lúc.
async function runOnce(): Promise<boolean> {
  const job = await claimNextJob();
  if (!job) return false;

  const parsed = payloadSchema.safeParse(job.payload);
  if (!parsed.success) {
    await failJob(job, "Payload của job không hợp lệ.", { permanent: true });
    console.error(`[worker] job ${job.id} có payload sai, bỏ qua`);
    return true;
  }
  const { documentId } = parsed.data;

  try {
    await handle(job, documentId);
    await completeJob(job.id);
    console.log(`[worker] ${job.type} xong (job ${job.id})`);
  } catch (err) {
    const message = (
      err instanceof Error ? err.message : "Lỗi không xác định"
    ).slice(0, MAX_MESSAGE_CHARS);
    const permanent =
      err instanceof PermanentJobError || job.attempts >= MAX_ATTEMPTS;
    const outcome = await failJob(job, message, { permanent });
    if (outcome === "failed") {
      await prisma.document.update({
        where: { id: documentId },
        data: { status: "failed", error: message },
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
