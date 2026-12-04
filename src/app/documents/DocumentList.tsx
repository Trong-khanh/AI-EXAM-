import Link from "next/link";
import { redirect } from "next/navigation";
import { documentStatus } from "@/components/document-status";
import { badge, card } from "@/components/ui";
import { getSessionUserId } from "@/server/auth/current-user";
import { listDocuments } from "@/server/documents/list-documents";

const KIND_LABEL: Record<string, string> = {
  exam: "Đề thi",
  answer_key: "Đáp án",
  other: "Khác",
};

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;
}

export async function DocumentList() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");
  const docs = await listDocuments(userId);

  if (docs.length === 0) {
    return (
      <section className={`${card} p-6 text-center`}>
        <p className="font-medium">Chưa có tài liệu nào</p>
        <p className="mt-1 text-sm text-muted">
          Tải đề đầu tiên lên ở khung phía trên.
        </p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-muted">
        Đã tải lên ({docs.length})
      </h2>
      <ul className="flex flex-col gap-2">
        {docs.map((doc) => {
          const status = documentStatus(doc.status);
          return (
            <li key={doc.id}>
              <Link
                href={`/documents/${doc.id}/review`}
                className={`${card} flex items-center gap-3 p-4 transition-colors hover:border-emerald-600`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{doc.originalName}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {KIND_LABEL[doc.kind] ?? doc.kind} ·{" "}
                    {formatSize(doc.sizeBytes)} ·{" "}
                    {doc.createdAt.toLocaleDateString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </p>
                  <span className={`${badge[status.tone]} mt-2`}>
                    {status.label}
                  </span>
                  {doc.error && (
                    <p
                      className={`mt-1 text-xs whitespace-pre-line ${
                        doc.status === "failed"
                          ? "text-red-700 dark:text-red-400"
                          : "text-amber-800 dark:text-amber-300"
                      }`}
                    >
                      {doc.error}
                    </p>
                  )}
                </div>
                <span aria-hidden className="text-xl text-muted">
                  ›
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function DocumentListSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-label="Đang tải danh sách">
      {[0, 1, 2].map((i) => (
        <div key={i} className={`${card} h-24 animate-pulse bg-subtle`} />
      ))}
    </div>
  );
}
