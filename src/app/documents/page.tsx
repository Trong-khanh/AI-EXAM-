import Link from "next/link";
import { Suspense } from "react";
import { DocumentList } from "./DocumentList";
import { LogoutButton } from "./LogoutButton";
import { UploadForm } from "./UploadForm";

export default function DocumentsPage() {
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 p-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Tài liệu</h1>
        <div className="flex items-center gap-3">
          <Link href="/practice" className="text-sm underline">
            Luyện thi
          </Link>
          <LogoutButton />
        </div>
      </header>
      <UploadForm />
      <Suspense
        fallback={
          <p className="text-sm text-zinc-600">Đang tải danh sách...</p>
        }
      >
        <DocumentList />
      </Suspense>
    </main>
  );
}
