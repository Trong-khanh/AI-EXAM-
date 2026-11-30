import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { AppHeader } from "@/components/AppHeader";
import { documentStatus } from "@/components/document-status";
import { alert, badge, card, pageMain } from "@/components/ui";
import { getSessionUserId } from "@/server/auth/current-user";
import { checkQuality } from "@/server/parsing/quality";
import { loadReviewPage } from "@/server/review/load-review-page";
import type { ReviewQuestion } from "@/server/review/questions";
import { ReviewList } from "./ReviewList";

const IN_PROGRESS = new Set(["uploaded", "extracting", "parsing"]);

// Lý do gắn cờ được tính lại từ nội dung câu, nên sửa câu xong là lý do cũng cập nhật theo.
function questionFlags(questions: ReviewQuestion[]): Record<string, string[]> {
  const { flags } = checkQuality(
    questions.map((q) => ({
      type: q.questionType,
      stem: q.stem,
      options: q.options,
    })),
  );
  return Object.fromEntries(questions.map((q, i) => [q.id, flags[i]]));
}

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
        <h1 className="text-2xl font-semibold break-words">Xem đề</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span className="break-all">{document.originalName}</span>
          <span className={badge[status.tone]}>{status.label}</span>
        </div>
        {document.error && (
          <p
            className={`${document.status === "failed" ? alert.danger : alert.warning} whitespace-pre-line`}
          >
            {document.error}
          </p>
        )}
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
          ready={document.status === "ready"}
          initial={questions}
          flags={questionFlags(questions)}
          subjects={subjects}
        />
      )}
    </>
  );
}
