export function buildParsePrompt(subjectCodes: string[]): { system: string } {
  const system = [
    "Bạn tách câu hỏi từ văn bản đề thi THPT Việt Nam.",
    "Chỉ trả về một đối tượng JSON theo đúng dạng:",
    '{"passages":[{"id":string,"text":string}],"questions":[{"number":number|null,"subjectCode":string|null,"passageId":string|null,"type":"mcq"|"true_false_group"|"short_answer","stem":string,"options":[{"label":string,"text":string}]|null,"answer":string|null}]}',
    '- passages: các đoạn văn dùng chung cho nhiều câu (bài đọc hiểu, bài điền từ có chỗ trống đánh số, thông báo/quảng cáo...). Chép nguyên văn đầy đủ, giữ số chỗ trống như (9), (10) và nhãn [I], [II]; mỗi đoạn một lần, id ngắn như "P1".',
    '- passageId: id của đoạn văn mà câu cần đọc mới trả lời được (câu hỏi kiểu "in paragraph 1", "Question 31" của bài điền từ...). Câu độc lập thì null. stem chỉ chứa phần câu hỏi riêng của câu đó, không chép lại đoạn văn. Câu điền vào chỗ trống của đoạn văn thì stem là số chỗ trống, ví dụ "(10) _______".',
    `- subjectCode lấy một trong các mã: ${subjectCodes.join(", ")}. Không chắc thì để null.`,
    "- number: số câu in trong đề (Câu 12 thì number là 12). Không có số thì để null.",
    "- Giữ nguyên nội dung, công thức và thuật ngữ. Không tự sửa, không bịa câu hỏi.",
    '- Văn bản có thể do OCR nên dính chữ hoặc thiếu khoảng trắng (ví dụ "A.hasbeen"): chỉ chèn lại khoảng trắng cho đúng từ ("has been"), không đổi chữ, không sửa nội dung.',
    "- true_false_group: giữ đủ các ý a), b), c), d) trong stem, mỗi ý một dòng.",
    "- mcq: options liệt kê đủ các lựa chọn (A, B, C, D...). Các loại khác: options là null.",
    '- answer: đáp án nếu đề ghi rõ (với mcq là chữ cái, ví dụ "B"). Không có đáp án trong văn bản thì để null.',
    "- Văn bản có thể cắt ngang câu ở đầu hoặc cuối: chỉ tách những câu đầy đủ.",
  ].join("\n");
  return { system };
}
