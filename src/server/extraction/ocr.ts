import path from "node:path";
import { createWorker, type Worker } from "tesseract.js";
import { getEnv } from "@/lib/env";

// Một trang scan có thể chậm; quá ngưỡng này thì coi như lỗi để job retry, không treo worker.
const PAGE_TIMEOUT_MS = 120_000;

export type OcrResult = { text: string; confidence: number };

// Khởi tạo Tesseract một lần cho cả tiến trình; tải dữ liệu ngôn ngữ ở lần đầu.
let workerPromise: Promise<Worker> | undefined;

function getWorker(): Promise<Worker> {
  // Dữ liệu ngôn ngữ (vài MB) nằm trong STORAGE_DIR đã gitignore, không rơi vào thư mục repo.
  const cachePath = path.join(getEnv().STORAGE_DIR, "ocr-cache");
  // Không có errorHandler thì Tesseract ném lỗi ra ngoài và làm sập cả tiến trình worker.
  // Lỗi của từng trang đã được trả về qua promise của recognize, nên chỉ cần ghi log ở đây.
  workerPromise ??= createWorker(["vie", "eng"], undefined, {
    cachePath,
    errorHandler: (err: unknown) => console.error("[ocr] lỗi Tesseract:", err),
  }).catch((err: unknown) => {
    workerPromise = undefined;
    throw err;
  });
  return workerPromise;
}

export async function ocrImage(png: Buffer): Promise<OcrResult> {
  const worker = await getWorker();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("OCR quá thời gian cho một trang")),
      PAGE_TIMEOUT_MS,
    );
  });
  try {
    const { data } = await Promise.race([worker.recognize(png), timeout]);
    return { text: data.text.trim(), confidence: data.confidence };
  } finally {
    clearTimeout(timer);
  }
}

export async function terminateOcr(): Promise<void> {
  const pending = workerPromise;
  workerPromise = undefined;
  // Khởi tạo đã lỗi thì không còn worker nào để dừng.
  if (pending) {
    const worker = await pending.catch(() => null);
    await worker?.terminate();
  }
}
