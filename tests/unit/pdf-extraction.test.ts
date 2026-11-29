import { describe, expect, it } from "vitest";
import { readPdfText, renderPdfPage } from "@/server/extraction/pdf";

// Tạo PDF tối giản ngay trong test để không phải commit file đề thật hay binary.
// Mỗi phần tử là text của một trang; chuỗi rỗng tạo trang không có chữ (giống trang scan).
function buildPdf(pages: string[]): Buffer {
  const objects: string[] = [];
  const pageRefs = pages.map((_, i) => `${3 + i * 2} 0 R`).join(" ");
  const fontObj = 3 + pages.length * 2;
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(`<< /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >>`);
  pages.forEach((text, i) => {
    const contentObj = 4 + i * 2;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents ${contentObj} 0 R /Resources << /Font << /F1 ${fontObj} 0 R >> >> >>`,
    );
    const stream = text ? `BT /F1 12 Tf 20 250 Td (${text}) Tj ET` : "";
    objects.push(
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  });
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(body));
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    body += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

describe("readPdfText", () => {
  it("trả text từng trang theo đúng số trang, trang trống là chuỗi rỗng", async () => {
    const pages = await readPdfText(
      buildPdf(["Question one about tenses", "", "Question three"]),
    );
    expect(pages.map((p) => p.pageNo)).toEqual([1, 2, 3]);
    expect(pages[0].text).toContain("Question one");
    expect(pages[1].text).toBe("");
    expect(pages[2].text).toContain("Question three");
  });
});

describe("renderPdfPage", () => {
  it("render trang thành PNG hợp lệ để đưa vào OCR", async () => {
    const png = await renderPdfPage(buildPdf(["Hello"]), 1);
    expect(
      png
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe(true);
  });
});
