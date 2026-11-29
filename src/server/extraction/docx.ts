import mammoth from "mammoth";

// DOCX không có khái niệm trang cố định; gom đoạn thành khối cỡ này để giữ thứ tự và thuận tiện cho việc xem lại.
const BLOCK_CHARS = 4000;

export async function readDocxBlocks(data: Buffer): Promise<string[]> {
  const { value } = await mammoth.extractRawText({ buffer: data });
  return groupLines(value, BLOCK_CHARS);
}

export function groupLines(text: string, budget: number): string[] {
  const blocks: string[] = [];
  let current = "";
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (current && current.length + line.length + 1 > budget) {
      blocks.push(current);
      current = "";
    }
    current = current ? `${current}\n${line}` : line;
  }
  if (current) blocks.push(current);
  return blocks;
}
