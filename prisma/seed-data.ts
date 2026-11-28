export type SeedSubject = { code: string; nameVi: string };

export type SeedTopic = {
  subjectCode: string;
  code: string;
  nameVi: string;
  parentCode?: string;
};

// Các môn THPT. Cấu trúc đề 2027 chưa công bố nên chỉ tiếng Anh có chủ đề mẫu.
export const subjects: SeedSubject[] = [
  { code: "ENG", nameVi: "Tiếng Anh" },
  { code: "MATH", nameVi: "Toán" },
  { code: "LIT", nameVi: "Ngữ văn" },
  { code: "PHY", nameVi: "Vật lí" },
  { code: "CHE", nameVi: "Hóa học" },
  { code: "BIO", nameVi: "Sinh học" },
  { code: "HIS", nameVi: "Lịch sử" },
  { code: "GEO", nameVi: "Địa lí" },
  { code: "CIV", nameVi: "Giáo dục công dân" },
];

// Chủ đề tiếng Anh là khung ban đầu, cần đối chiếu với cấu trúc đề chính thức khi có.
export const topics: SeedTopic[] = [
  { subjectCode: "ENG", code: "PHONETICS", nameVi: "Ngữ âm" },
  { subjectCode: "ENG", code: "VOCAB", nameVi: "Từ vựng" },
  { subjectCode: "ENG", code: "GRAMMAR", nameVi: "Ngữ pháp" },
  {
    subjectCode: "ENG",
    code: "GRAMMAR_TENSE",
    nameVi: "Thì của động từ",
    parentCode: "GRAMMAR",
  },
  {
    subjectCode: "ENG",
    code: "GRAMMAR_PASSIVE",
    nameVi: "Câu bị động",
    parentCode: "GRAMMAR",
  },
  {
    subjectCode: "ENG",
    code: "GRAMMAR_CONDITIONAL",
    nameVi: "Câu điều kiện",
    parentCode: "GRAMMAR",
  },
  { subjectCode: "ENG", code: "COMMUNICATION", nameVi: "Giao tiếp" },
  { subjectCode: "ENG", code: "READING", nameVi: "Đọc hiểu" },
  { subjectCode: "ENG", code: "WRITING", nameVi: "Viết lại câu và sắp xếp" },
  { subjectCode: "ENG", code: "ERROR", nameVi: "Tìm lỗi sai" },
];
