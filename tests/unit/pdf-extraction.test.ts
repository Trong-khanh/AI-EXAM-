import { describe, expect, it } from "vitest";
import { readPdfText, renderPdfPage } from "@/server/extraction/pdf";
import { buildPdf } from "../support/build-pdf";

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

  it("giữ xuống dòng giữa các dòng và chỉ gộp khoảng trắng trong từng dòng", async () => {
    const pages = await readPdfText(
      buildPdf([
        [
          "Question 4.   Which  is correct?",
          "A. As soon as",
          "B. When",
          "Question 5. Next one",
        ],
      ]),
    );
    expect(pages[0].text).toBe(
      "Question 4. Which is correct?\nA. As soon as\nB. When\nQuestion 5. Next one",
    );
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
