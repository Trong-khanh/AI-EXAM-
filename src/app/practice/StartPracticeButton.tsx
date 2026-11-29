"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function StartPracticeButton({
  documentId,
  subjectId,
  label,
}: {
  documentId?: string;
  subjectId?: number;
  label: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId, subjectId }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok || !isCreated(data)) {
        setError(readError(data) ?? "Không tạo được lượt làm bài.");
        setBusy(false);
        return;
      }
      router.push(`/practice/${data.attemptId}`);
    } catch {
      setError("Mất kết nối tới máy chủ. Thử lại.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={start}
        disabled={busy}
        className="rounded bg-emerald-700 px-3 py-2 text-sm text-white disabled:opacity-50"
      >
        {busy ? "Đang tạo..." : label}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

function isCreated(data: unknown): data is { attemptId: string } {
  return (
    typeof data === "object" &&
    data !== null &&
    "attemptId" in data &&
    typeof data.attemptId === "string"
  );
}

function readError(data: unknown): string | null {
  return typeof data === "object" &&
    data !== null &&
    "error" in data &&
    typeof data.error === "string"
    ? data.error
    : null;
}
