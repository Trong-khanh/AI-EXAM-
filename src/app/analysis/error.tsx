"use client";

import { useEffect } from "react";
import { AppHeader } from "@/components/AppHeader";
import { button, card, pageMain } from "@/components/ui";

// Ranh giới lỗi bọc cả page.tsx, nên phải tự vẽ lại header để vẫn điều hướng được.
export default function AnalysisError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <>
      <AppHeader active="analysis" />
      <main className={pageMain}>
        <div className={`${card} p-6 text-center`}>
          <p className="font-medium">Không tải được trang phân tích</p>
          <p className="mt-1 text-sm text-muted">
            Máy chủ hoặc cơ sở dữ liệu đang gặp lỗi. Thử lại sau ít phút.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            className={`${button.primary} mt-4`}
          >
            Thử lại
          </button>
        </div>
      </main>
    </>
  );
}
