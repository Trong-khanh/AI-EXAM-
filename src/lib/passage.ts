// Đoạn văn dùng chung (bài đọc, bài điền từ) được ghép vào trước câu hỏi trong cột stem, vì schema chưa có
// bảng đoạn văn riêng. Dấu phân cách cho phép giao diện tách lại để hiển thị đoạn văn trong khung riêng.
export const PASSAGE_SEPARATOR = "\n\n---\n\n";

export function composeStem(
  passage: string | null | undefined,
  question: string,
): string {
  return passage
    ? `${passage.trim()}${PASSAGE_SEPARATOR}${question}`
    : question;
}

export function splitStem(stem: string): {
  passage: string | null;
  question: string;
} {
  const at = stem.indexOf(PASSAGE_SEPARATOR);
  if (at < 0) return { passage: null, question: stem };
  return {
    passage: stem.slice(0, at),
    question: stem.slice(at + PASSAGE_SEPARATOR.length),
  };
}
