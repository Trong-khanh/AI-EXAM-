import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSessionUserId } from "@/server/auth/current-user";
import { loadReviewPage } from "@/server/review/load-review-page";
import { StartPracticeButton } from "@/app/practice/StartPracticeButton";
import { ReviewList } from "./ReviewList";

const STATUS_LABEL: Record<string, string> = {
  uploaded: "Đã tải lên",
  extracting: "Đang trích xuất",
  parsing: "Đang tách câu hỏi",
  ready: "Sẵn sàng",
  failed: "Lỗi",
};

const IN_PROGRESS = new Set(["uploaded", "extracting", "parsing"]);

// Truy cập params và cookie phải nằm trong Suspense để Next.js vẫn prerender được khung trang.
export default function ReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4">
      <Link href="/documents" className="text-sm text-zinc-600 underline">
        ← Danh sách tài liệu
      </Link>
      <Suspense
        fallback={<p className="text-sm text-zinc-600">Đang tải câu hỏi...</p>}
      >
        <ReviewContent params={params} />
      </Suspense>
    </main>
  );
}

async function ReviewContent({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const parsed = z.uuid().safeParse((await params).id);
  if (!parsed.success) notFound();

  const data = await loadReviewPage(userId, parsed.data);
  if (!data) notFound();

  const { document, questions, subjects } = data;
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="break-all text-xl font-semibold">
          Duyệt câu hỏi: {document.originalName}
        </h1>
        <p className="text-sm text-zinc-600">
          Trạng thái: {STATUS_LABEL[document.status] ?? document.status}
        </p>
        {document.error && (
          <p className="text-sm text-red-600">{document.error}</p>
        )}
        {questions.some((q) => q.reviewStatus === "approved") && (
          <div className="mt-2 self-start">
            <StartPracticeButton
              documentId={document.id}
              label="Luyện đề này"
            />
          </div>
        )}
      </header>

      {questions.length === 0 ? (
        <p className="text-sm text-zinc-600">
          {IN_PROGRESS.has(document.status)
            ? "Tài liệu đang được xử lý. Tải lại trang sau ít phút."
            : "Chưa có câu hỏi nào được tách từ tài liệu này."}
        </p>
      ) : (
        <ReviewList initial={questions} subjects={subjects} />
      )}
    </>
  );
}
