import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { AppHeader } from "@/components/AppHeader";
import { documentStatus } from "@/components/document-status";
import { alert, badge, card, pageMain } from "@/components/ui";
import { getSessionUserId } from "@/server/auth/current-user";
import { loadReviewPage } from "@/server/review/load-review-page";
import { ReviewList } from "./ReviewList";

const IN_PROGRESS = new Set(["uploaded", "extracting", "parsing"]);

// Truy cập params và cookie phải nằm trong Suspense để Next.js vẫn prerender được khung trang.
export default function ReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <>
      <AppHeader active="documents" />
      <main className={pageMain}>
        <Link
          href="/documents"
          className="-my-2 inline-flex min-h-11 items-center self-start text-sm text-muted hover:text-foreground"
        >
          ← Tài liệu
        </Link>
        <Suspense
          fallback={<p className="text-sm text-muted">Đang tải câu hỏi...</p>}
        >
          <ReviewContent params={params} />
        </Suspense>
      </main>
    </>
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
  const status = documentStatus(document.status);
  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold break-words">Duyệt câu hỏi</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span className="break-all">{document.originalName}</span>
          <span className={badge[status.tone]}>{status.label}</span>
        </div>
        {document.error && <p className={alert.danger}>{document.error}</p>}
      </header>

      {questions.length === 0 ? (
        <section className={`${card} p-6 text-center`}>
          <p className="font-medium">
            {IN_PROGRESS.has(document.status)
              ? "Tài liệu đang được xử lý"
              : "Chưa có câu hỏi nào"}
          </p>
          <p className="mt-1 text-sm text-muted">
            {IN_PROGRESS.has(document.status)
              ? "Tải lại trang sau ít phút."
              : "Không tách được câu hỏi từ tài liệu này."}
          </p>
        </section>
      ) : (
        <ReviewList
          documentId={document.id}
          initial={questions}
          subjects={subjects}
        />
      )}
    </>
  );
}
