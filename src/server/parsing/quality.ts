// Kiểm tra tự động thay cho bước người dùng duyệt từng câu: câu không đạt vẫn vào đề nhưng bị gắn cờ "cần xem lại".

import { splitStem } from "@/lib/passage";

export type QualityInput = {
  number?: number | null;
  type: "mcq" | "true_false_group" | "short_answer";
  stem: string;
  options: { label: string; text: string }[] | null;
};

export type QualityReport = {
  // Cùng thứ tự với đầu vào; mảng rỗng nghĩa là câu đạt.
  flags: string[][];
  // Số câu bị thiếu trong dãy đánh số của đề (1..số lớn nhất).
  missingNumbers: number[];
};

const EXPECTED_MCQ_OPTIONS = ["A", "B", "C", "D"];
const TF_ITEMS = ["a", "b", "c", "d"];

function normalizeStem(stem: string): string {
  return stem.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

// Câu hỏi nhắc tới đoạn văn hoặc chỉ là một chỗ trống đánh số thì không trả lời được nếu thiếu đoạn văn.
const NEEDS_PASSAGE =
  /\b(paragraph|passage|the text|the article)\b|đoạn văn|bài đọc|^\s*(question\s*)?\(?\d{1,3}\)?[.:]?\s*_*\s*$/i;

function trueFalseItems(stem: string): Set<string> {
  const found = new Set<string>();
  for (const m of stem.matchAll(/(?:^|[\s(])([a-dA-D])\s*[).]/g)) {
    found.add(m[1].toLowerCase());
  }
  return found;
}

export function checkQuality(questions: QualityInput[]): QualityReport {
  const firstIndexByStem = new Map<string, number>();
  const seenNumbers = new Map<number, number>();

  const flags = questions.map((q, i) => {
    const out: string[] = [];

    if (q.type === "mcq") {
      const labels = (q.options ?? []).map((o) => o.label.trim().toUpperCase());
      if (labels.length !== EXPECTED_MCQ_OPTIONS.length) {
        out.push(`Có ${labels.length} lựa chọn, đề thường có 4.`);
      } else if (labels.join() !== EXPECTED_MCQ_OPTIONS.join()) {
        out.push(`Nhãn lựa chọn lạ: ${labels.join(", ")}.`);
      }
      if ((q.options ?? []).some((o) => o.text.trim().length === 0)) {
        out.push("Có lựa chọn bị trống.");
      }
    }

    if (q.type === "true_false_group") {
      const items = trueFalseItems(q.stem);
      const missing = TF_ITEMS.filter((item) => !items.has(item));
      if (missing.length > 0) {
        out.push(`Không thấy ý ${missing.join(", ")}).`);
      }
    }

    const { passage, question } = splitStem(q.stem);
    // Câu đúng/sai tự mang tư liệu ("Cho đoạn văn sau: ...") và câu dài thường đã chứa đoạn văn, nên chỉ xét
    // câu trắc nghiệm / trả lời ngắn có phần câu hỏi ngắn.
    if (
      !passage &&
      q.type !== "true_false_group" &&
      question.length < 300 &&
      NEEDS_PASSAGE.test(question)
    ) {
      out.push("Câu cần đoạn văn nhưng không tìm thấy đoạn văn.");
    }

    // Các câu điền từ cùng đoạn văn có thể có câu hỏi giống nhau ("_______"), nên so cả lựa chọn.
    const key = `${normalizeStem(q.stem)}|${JSON.stringify(q.options ?? null)}`;
    const first = firstIndexByStem.get(key);
    if (first === undefined) {
      firstIndexByStem.set(key, i);
    } else {
      out.push(`Trùng nội dung với câu thứ ${first + 1}.`);
    }

    if (q.number != null) {
      const previous = seenNumbers.get(q.number);
      if (previous !== undefined) {
        out.push(`Trùng số câu ${q.number} với câu thứ ${previous + 1}.`);
      } else {
        seenNumbers.set(q.number, i);
      }
    }
    return out;
  });

  const numbers = [...seenNumbers.keys()];
  const max = numbers.length > 0 ? Math.max(...numbers) : 0;
  const missingNumbers: number[] = [];
  for (let n = 1; n <= max; n++) {
    if (!seenNumbers.has(n)) missingNumbers.push(n);
  }
  return { flags, missingNumbers };
}

// Đề bị chia thành nhiều đoạn khi gửi AI; câu đầu/cuối đoạn có thể bị cắt nên thiếu số là dấu hiệu cần báo.
export function describeMissing(missing: number[]): string | null {
  if (missing.length === 0) return null;
  const shown = missing.slice(0, 10).join(", ");
  const more = missing.length > 10 ? ` và ${missing.length - 10} câu khác` : "";
  return `Có thể thiếu câu số ${shown}${more}. Hãy mở trang xem đề để kiểm tra.`;
}
