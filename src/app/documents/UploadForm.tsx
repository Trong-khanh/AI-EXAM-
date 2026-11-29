"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { alert, button, card } from "@/components/ui";

type Status =
  | { state: "idle" }
  | { state: "uploading" }
  | { state: "done"; message: string }
  | { state: "error"; message: string };

const KINDS = [
  { value: "exam", label: "Đề thi" },
  { value: "answer_key", label: "Đáp án" },
  { value: "other", label: "Khác" },
];

export function UploadForm() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [fileName, setFileName] = useState<string | null>(null);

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
      setFileName(null);
      router.refresh();
    } catch {
      setStatus({
        state: "error",
        message: "Không kết nối được máy chủ. Thử lại sau.",
      });
    }
  }

  const uploading = status.state === "uploading";

  return (
    <form onSubmit={onSubmit} className={`${card} flex flex-col gap-4 p-4`}>
      <h2 className="font-semibold">Tải tài liệu lên</h2>

      <label className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed border-line px-4 py-6 text-center transition-colors hover:border-emerald-600 hover:bg-subtle has-focus-visible:border-emerald-600">
        <span className="text-sm font-medium">
          {fileName ?? "Chạm để chọn file"}
        </span>
        <span className="text-xs text-muted">
          PDF, DOCX, JPG hoặc PNG, tối đa 4 MB
        </span>
        <input
          name="file"
          type="file"
          accept=".pdf,.docx,.jpg,.jpeg,.png"
          required
          disabled={uploading}
          className="sr-only"
          onChange={(e) => {
            setFileName(e.target.files?.[0]?.name ?? null);
            setStatus({ state: "idle" });
          }}
        />
      </label>

      <fieldset className="flex flex-col gap-1.5" disabled={uploading}>
        <legend className="mb-1.5 text-sm font-medium">Loại tài liệu</legend>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-subtle p-1">
          {KINDS.map((kind) => (
            <label
              key={kind.value}
              className="flex min-h-10 cursor-pointer items-center justify-center rounded-md text-sm text-muted transition-colors has-checked:bg-surface has-checked:font-medium has-checked:text-foreground has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-emerald-600"
            >
              <input
                type="radio"
                name="kind"
                value={kind.value}
                defaultChecked={kind.value === "exam"}
                className="sr-only"
              />
              {kind.label}
            </label>
          ))}
        </div>
      </fieldset>

      <button type="submit" disabled={uploading} className={button.primary}>
        {uploading ? "Đang tải lên..." : "Tải lên"}
      </button>

      {status.state === "done" && (
        <p role="status" className={alert.success}>
          {status.message}
        </p>
      )}
      {status.state === "error" && (
        <p role="alert" className={alert.danger}>
          {status.message}
        </p>
      )}
    </form>
  );
}
