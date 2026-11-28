import { describe, expect, it } from "vitest";
import {
  UnsupportedFileError,
  detectFileType,
} from "@/server/documents/file-types";

const pdf = Buffer.from("%PDF-1.7\n...");
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
const docx = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from("[Content_Types].xmlword/document.xml"),
]);
const legacyDoc = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]);

describe("detectFileType", () => {
  it("nhận đúng PDF, PNG, JPG (cả .jpeg), DOCX", () => {
    expect(detectFileType(pdf, "de.pdf").ext).toBe("pdf");
    expect(detectFileType(png, "anh.PNG").ext).toBe("png");
    expect(detectFileType(jpg, "anh.jpeg").ext).toBe("jpg");
    expect(detectFileType(docx, "de.docx").ext).toBe("docx");
  });

  it("từ chối khi đuôi không khớp nội dung", () => {
    expect(() => detectFileType(pdf, "de.png")).toThrow(UnsupportedFileError);
  });

  it("từ chối zip không phải DOCX", () => {
    const zip = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from("notes.txt"),
    ]);
    expect(() => detectFileType(zip, "x.docx")).toThrow(UnsupportedFileError);
  });

  it("từ chối .doc cũ với thông báo hướng dẫn", () => {
    expect(() => detectFileType(legacyDoc, "de.doc")).toThrow(/\.docx/);
  });

  it("từ chối nội dung lạ", () => {
    expect(() => detectFileType(Buffer.from("hello"), "a.txt")).toThrow(
      UnsupportedFileError,
    );
  });
});
