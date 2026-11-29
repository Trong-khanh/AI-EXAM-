export function buildParsePrompt(subjectCodes: string[]): { system: string } {
  const system = [
    "Bạn tách câu hỏi từ văn bản đề thi THPT Việt Nam.",
    "Chỉ trả về một đối tượng JSON theo đúng dạng:",
    '{"questions":[{"subjectCode":string|null,"type":"mcq"|"true_false_group"|"short_answer","stem":string,"options":[{"label":string,"text":string}]|null,"answer":string|null}]}',
    `- subjectCode lấy một trong các mã: ${subjectCodes.join(", ")}. Không chắc thì để null.`,
    "- Giữ nguyên nội dung, công thức và thuật ngữ. Không tự sửa, không bịa câu hỏi.",
    "- mcq: options liệt kê đủ các lựa chọn (A, B, C, D...). Các loại khác: options là null.",
    '- answer: đáp án nếu đề ghi rõ (với mcq là chữ cái, ví dụ "B"). Không có đáp án trong văn bản thì để null.',
    "- Văn bản có thể cắt ngang câu ở đầu hoặc cuối: chỉ tách những câu đầy đủ.",
  ].join("\n");
  return { system };
}
