// Tạo PDF tối giản ngay trong test để không phải commit file đề thật hay binary.
// Mỗi phần tử là text của một trang (mảng thì mỗi phần tử một dòng); chuỗi rỗng tạo trang không có chữ (giống trang scan).
export function buildPdf(pages: (string | string[])[]): Buffer {
  const objects: string[] = [];
  const pageRefs = pages.map((_, i) => `${3 + i * 2} 0 R`).join(" ");
  const fontObj = 3 + pages.length * 2;
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(`<< /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >>`);
  pages.forEach((text, i) => {
    const contentObj = 4 + i * 2;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1200 300] /Contents ${contentObj} 0 R /Resources << /Font << /F1 ${fontObj} 0 R >> >> >>`,
    );
    const lines = typeof text === "string" ? [text] : text;
    const shown = lines.map((line) => `(${line}) Tj`).join(" 0 -20 Td ");
    const stream = text.length ? `BT /F1 12 Tf 20 250 Td ${shown} ET` : "";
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
