import { createCanvas } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

// Trang có ít hơn ngưỡng này thường là trang scan (chỉ có ảnh), cần OCR.
export const MIN_TEXT_CHARS = 20;

export type PdfPageText = { pageNo: number; text: string };

// pdf.js mặc định dựng canvas bằng DOM; ở Node dùng @napi-rs/canvas thay thế.
// Phải có đủ các phương thức mà pdf.js gọi, kể cả getNoAlphaContext (thiếu là render lỗi).
type NodeCanvas = ReturnType<typeof createCanvas>;

class NodeCanvasFactory {
  create(width: number, height: number) {
    if (width <= 0 || height <= 0)
      throw new Error("Kích thước canvas không hợp lệ");
    const canvas = createCanvas(width, height);
    return { canvas, context: canvas.getContext("2d") };
  }
  reset(target: { canvas: NodeCanvas | null }, width: number, height: number) {
    if (!target.canvas) throw new Error("Chưa có canvas để đặt lại");
    target.canvas.width = width;
    target.canvas.height = height;
  }
  destroy(target: { canvas: NodeCanvas | null; context: unknown }) {
    if (target.canvas) {
      target.canvas.width = 0;
      target.canvas.height = 0;
    }
    target.canvas = null;
    target.context = null;
  }
  getNoAlphaContext(canvas: NodeCanvas) {
    return canvas.getContext("2d");
  }
}

// Trả về loading task để đóng đúng cách; doc.destroy() không có trên PDFDocumentProxy.
function openDocument(data: Buffer) {
  return getDocument({
    data: new Uint8Array(data),
    verbosity: 0,
    CanvasFactory: NodeCanvasFactory,
  });
}

export async function readPdfText(data: Buffer): Promise<PdfPageText[]> {
  const task = openDocument(data);
  try {
    const doc = await task.promise;
    const pages: PdfPageText[] = [];
    for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
      const page = await doc.getPage(pageNo);
      const content = await page.getTextContent();
      // pdf.js tự chèn item " " giữa các từ nên nối bằng chuỗi rỗng (như text layer của pdf.js);
      // nối bằng " " sẽ tách cả chỉ số trên như "31st" thành "31 st".
      const raw = content.items
        .map((item) =>
          "str" in item ? item.str + (item.hasEOL ? "\n" : "") : "",
        )
        .join("");
      // Giữ xuống dòng để mốc "Question N" và nhãn "A." vẫn nằm đầu dòng như bản DOCX.
      const text = raw
        .split("\n")
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter((line) => line.length > 0)
        .join("\n");
      pages.push({ pageNo, text });
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

// Scale 2 (~144 DPI) đủ rõ cho OCR chữ thường mà không làm ảnh quá lớn.
export async function renderPdfPage(
  data: Buffer,
  pageNo: number,
  scale = 2,
): Promise<Buffer> {
  const task = openDocument(data);
  try {
    const doc = await task.promise;
    const page = await doc.getPage(pageNo);
    const viewport = page.getViewport({ scale });
    const { canvas, context } = new NodeCanvasFactory().create(
      Math.ceil(viewport.width),
      Math.ceil(viewport.height),
    );
    // Canvas của @napi-rs có đủ API mà pdf.js gọi khi render, nhưng kiểu TypeScript của pdf.js chỉ mô tả DOM.
    await page.render({
      canvasContext: context as unknown as CanvasRenderingContext2D,
      canvas: canvas as unknown as HTMLCanvasElement,
      viewport,
    }).promise;
    return canvas.encode("png");
  } finally {
    await task.destroy();
  }
}
