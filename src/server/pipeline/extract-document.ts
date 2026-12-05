import { prisma } from "@/lib/db";
import { readDocxBlocks } from "@/server/extraction/docx";
import { ocrImage } from "@/server/extraction/ocr";
import {
  MIN_TEXT_CHARS,
  readPdfText,
  renderPdfPage,
} from "@/server/extraction/pdf";
import { enqueueJob } from "@/server/jobs/queue";
import { PermanentJobError } from "@/server/jobs/errors";
import { getStorage } from "@/server/storage/get-storage";
import {
  StorageError,
  type ObjectReader,
} from "@/server/storage/object-storage";

type PageRow = {
  pageNo: number;
  method: "pdf_text" | "ocr" | "docx";
  rawText: string;
  confidence: number | null;
};

// Trích text từng trang rồi ghi document_pages, sau đó chuyển sang bước tách câu hỏi.
export async function extractDocument(
  documentId: string,
  storage: ObjectReader = getStorage(),
): Promise<void> {
  const doc = await prisma.document.findUniqueOrThrow({
    where: { id: documentId },
    select: { storageKey: true, mimeType: true },
  });
  await prisma.document.update({
    where: { id: documentId },
    data: { status: "extracting", error: null },
  });

  const data = await storage.get(doc.storageKey).catch((err: unknown) => {
    if (err instanceof StorageError && err.permanent) {
      throw new PermanentJobError(
        `Không đọc được file đề đã lưu: ${err.message}`,
      );
    }
    throw err;
  });
  const pages = await extractPages(data, doc.mimeType);
  if (pages.every((p) => p.rawText.length === 0)) {
    throw new PermanentJobError("Không đọc được chữ nào từ tài liệu này.");
  }

  // Xóa rồi ghi lại trong cùng transaction để chạy lại job vẫn cho cùng một kết quả.
  await prisma.$transaction(async (tx) => {
    await tx.documentPage.deleteMany({ where: { documentId } });
    await tx.documentPage.createMany({
      data: pages.map((page) => ({ documentId, ...page })),
    });
    await tx.document.update({
      where: { id: documentId },
      data: { status: "parsing" },
    });
    await enqueueJob(tx, "parse", { documentId });
  });
}

async function extractPages(
  data: Buffer,
  mimeType: string,
): Promise<PageRow[]> {
  if (mimeType === "application/pdf") return extractPdfPages(data);
  if (mimeType.endsWith("wordprocessingml.document")) {
    const blocks = await readDocxBlocks(data);
    return blocks.map((rawText, index) => ({
      pageNo: index + 1,
      method: "docx",
      rawText,
      confidence: null,
    }));
  }
  if (mimeType === "image/png" || mimeType === "image/jpeg") {
    const ocr = await ocrImage(data).catch((err: unknown) => {
      // Timeout là lỗi tạm thời; còn lại thường là file ảnh hỏng.
      if (err instanceof Error && err.message.includes("quá thời gian"))
        throw err;
      throw new PermanentJobError("Không đọc được ảnh, file có thể bị hỏng.");
    });
    return [
      {
        pageNo: 1,
        method: "ocr",
        rawText: ocr.text,
        confidence: ocr.confidence,
      },
    ];
  }
  throw new PermanentJobError(`Không hỗ trợ kiểu file ${mimeType}.`);
}

// Các lỗi này do chính file gây ra (hỏng, có mật khẩu) nên thử lại cũng vô ích.
const BROKEN_PDF_ERRORS = new Set(["InvalidPDFException", "PasswordException"]);

async function extractPdfPages(data: Buffer): Promise<PageRow[]> {
  const pages = await readPdfText(data).catch((err: unknown) => {
    if (err instanceof Error && BROKEN_PDF_ERRORS.has(err.name)) {
      throw new PermanentJobError("File PDF bị hỏng hoặc có mật khẩu.");
    }
    throw err;
  });
  const rows: PageRow[] = [];
  for (const page of pages) {
    if (page.text.length >= MIN_TEXT_CHARS) {
      rows.push({
        pageNo: page.pageNo,
        method: "pdf_text",
        rawText: page.text,
        confidence: null,
      });
      continue;
    }
    // Trang không có lớp chữ: render thành ảnh rồi OCR.
    const png = await renderPdfPage(data, page.pageNo);
    const ocr = await ocrImage(png);
    rows.push({
      pageNo: page.pageNo,
      method: "ocr",
      rawText: ocr.text,
      confidence: ocr.confidence,
    });
  }
  return rows;
}
