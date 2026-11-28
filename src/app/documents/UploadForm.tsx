"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Status =
  | { state: "idle" }
  | { state: "uploading" }
  | { state: "done"; message: string }
  | { state: "error"; message: string };

export function UploadForm() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>({ state: "idle" });

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    if (
      !(body.get("file") instanceof File) ||
      (body.get("file") as File).size === 0
    ) {
      setStatus({
        state: "error",
        message: "Chọn một file trước khi tải lên.",
      });
      return;
    }
    setStatus({ state: "uploading" });
    try {
      const res = await fetch("/api/documents", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        setStatus({
          state: "error",
          message: json?.error ?? `Lỗi ${res.status}`,
        });
        return;
      }
      setStatus({
        state: "done",
        message: "Đã tải lên. Tài liệu đang chờ xử lý.",
      });
      form.reset();
      router.refresh();
    } catch {
      setStatus({
        state: "error",
        message: "Không kết nối được máy chủ. Thử lại sau.",
      });
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-3 rounded border p-4"
    >
      <h2 className="font-medium">Tải tài liệu lên</h2>
      <p className="text-xs text-zinc-600">
        PDF, DOCX, JPG hoặc PNG, tối đa 4 MB.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <input
          name="file"
          type="file"
          accept=".pdf,.docx,.jpg,.jpeg,.png"
          required
          className="text-sm"
        />
        <select
          name="kind"
          defaultValue="exam"
          className="rounded border px-2 py-1 text-sm"
        >
          <option value="exam">Đề thi</option>
          <option value="answer_key">Đáp án</option>
          <option value="other">Khác</option>
        </select>
        <button
          type="submit"
          disabled={status.state === "uploading"}
          className="rounded bg-black px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {status.state === "uploading" ? "Đang tải lên..." : "Tải lên"}
        </button>
      </div>
      {status.state === "done" && (
        <p role="status" className="text-sm text-green-700">
          {status.message}
        </p>
      )}
      {status.state === "error" && (
        <p role="alert" className="text-sm text-red-600">
          {status.message}
        </p>
      )}
    </form>
  );
}
