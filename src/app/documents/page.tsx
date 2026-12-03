import { Suspense } from "react";
import { AppHeader } from "@/components/AppHeader";
import { pageMain } from "@/components/ui";
import { DocumentList, DocumentListSkeleton } from "./DocumentList";
import { UploadForm } from "./UploadForm";

export default function DocumentsPage() {
  return (
    <>
      <AppHeader active="documents" />
      <main className={pageMain}>
        <div>
          <h1 className="text-2xl font-semibold">Tài liệu</h1>
          <p className="mt-1 text-sm text-muted">
            Tải đề lên, AI tách câu và giải sẵn, rồi làm bài ngay.
          </p>
        </div>
        <UploadForm />
        <Suspense fallback={<DocumentListSkeleton />}>
          <DocumentList />
        </Suspense>
      </main>
    </>
  );
}
