import { prisma } from "@/lib/db";
import { listDocumentQuestions, type ReviewQuestion } from "./questions";

export type ReviewPageData = {
  document: {
    id: string;
    originalName: string;
    status: string;
    error: string | null;
  };
  questions: ReviewQuestion[];
  subjects: { id: number; code: string; nameVi: string }[];
};

// Gom dữ liệu cho màn hình review; null khi tài liệu không tồn tại hoặc không thuộc người dùng.
export async function loadReviewPage(
  userId: string,
  documentId: string,
): Promise<ReviewPageData | null> {
  const document = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: { id: true, originalName: true, status: true, error: true },
  });
  if (!document) return null;
  const [questions, subjects] = await Promise.all([
    listDocumentQuestions(userId, documentId),
    prisma.subject.findMany({
      select: { id: true, code: true, nameVi: true },
      orderBy: { id: "asc" },
    }),
  ]);
  return { document, questions: questions ?? [], subjects };
}
