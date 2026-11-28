export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
// Giới hạn 4 MB vì Vercel gói miễn phí từ chối body request lớn hơn ~4.5 MB.

export type SupportedFileType = {
  ext: "pdf" | "docx" | "jpg" | "png";
  mimeType: string;
};

const PDF_MAGIC = Buffer.from("%PDF-");
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const LEGACY_DOC_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0]);

export class UnsupportedFileError extends Error {}

// Kiểm tra nội dung thật (magic bytes) chứ không tin đuôi file hay Content-Type do client gửi.
export function detectFileType(
  data: Buffer,
  filename: string,
): SupportedFileType {
  const declaredExt = filename.toLowerCase().split(".").pop() ?? "";
  const detected = sniff(data);

  if (!detected) {
    if (data.subarray(0, LEGACY_DOC_MAGIC.length).equals(LEGACY_DOC_MAGIC)) {
      throw new UnsupportedFileError(
        "File .doc cũ chưa được hỗ trợ. Hãy lưu lại thành .docx rồi tải lên.",
      );
    }
    throw new UnsupportedFileError("Chỉ chấp nhận PDF, DOCX, JPG hoặc PNG.");
  }

  const allowedExts = detected.ext === "jpg" ? ["jpg", "jpeg"] : [detected.ext];
  if (!allowedExts.includes(declaredExt)) {
    throw new UnsupportedFileError(
      `Nội dung file là ${detected.ext.toUpperCase()} nhưng đuôi là .${declaredExt}.`,
    );
  }
  return detected;
}

function sniff(data: Buffer): SupportedFileType | null {
  if (data.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)) {
    return { ext: "pdf", mimeType: "application/pdf" };
  }
  if (data.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)) {
    return { ext: "png", mimeType: "image/png" };
  }
  if (data.subarray(0, JPG_MAGIC.length).equals(JPG_MAGIC)) {
    return { ext: "jpg", mimeType: "image/jpeg" };
  }
  // DOCX là file zip; phân biệt với zip thường bằng đường dẫn word/ trong danh mục file.
  if (
    data.subarray(0, ZIP_MAGIC.length).equals(ZIP_MAGIC) &&
    data.includes("word/")
  ) {
    return {
      ext: "docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  }
  return null;
}
