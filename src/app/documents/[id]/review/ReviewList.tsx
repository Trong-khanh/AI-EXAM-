"use client";

import { useState } from "react";
import type { ReviewQuestion } from "@/server/review/questions";

type Subject = { id: number; code: string; nameVi: string };
type Option = { label: string; text: string };

const REVIEW_LABEL: Record<ReviewQuestion["reviewStatus"], string> = {
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Đã từ chối",
};

const TYPE_LABEL: Record<ReviewQuestion["questionType"], string> = {
  mcq: "Trắc nghiệm",
  true_false_group: "Đúng/sai",
  short_answer: "Tự luận ngắn",
};

export function ReviewList({
  initial,
  subjects,
}: {
  initial: ReviewQuestion[];
  subjects: Subject[];
}) {
  const [questions, setQuestions] = useState(initial);
  const replace = (updated: ReviewQuestion) =>
    setQuestions((prev) =>
      prev.map((q) => (q.id === updated.id ? updated : q)),
    );

  return (
    <ol className="flex flex-col gap-4">
      {questions.map((question, index) => (
        <QuestionCard
          key={question.id}
          index={index + 1}
          question={question}
          subjects={subjects}
          onSaved={replace}
        />
      ))}
    </ol>
  );
}

function QuestionCard({
  index,
  question,
  subjects,
  onSaved,
}: {
  index: number;
  question: ReviewQuestion;
  subjects: Subject[];
  onSaved: (q: ReviewQuestion) => void;
}) {
  const [stem, setStem] = useState(question.stem);
  const [subjectId, setSubjectId] = useState(question.subjectId);
  const [optionsText, setOptionsText] = useState(
    formatOptions(question.options),
  );
  const [answer, setAnswer] = useState(question.answer?.value ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isMcq = question.questionType === "mcq";

  async function save(reviewStatus?: ReviewQuestion["reviewStatus"]) {
    setError(null);
    if (!stem.trim()) {
      setError("Nội dung câu hỏi không được để trống.");
      return;
    }
    const body: Record<string, unknown> = {
      stem: stem.trim(),
      subjectId,
      answer: answer.trim() === "" ? null : answer.trim(),
    };
    if (isMcq) {
      const options = parseOptions(optionsText);
      if (!options) {
        setError('Mỗi lựa chọn một dòng, dạng "A. nội dung", ít nhất 2 dòng.');
        return;
      }
      body.options = options;
    }
    if (reviewStatus) body.reviewStatus = reviewStatus;

    setBusy(true);
    try {
      const res = await fetch(`/api/questions/${question.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setError(readError(data) ?? "Không lưu được. Thử lại sau.");
        return;
      }
      if (isQuestionResponse(data)) onSaved(data.question);
    } catch {
      setError("Mất kết nối tới máy chủ. Thử lại.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium">Câu {index}</span>
        <span className="rounded bg-zinc-200 px-2 py-0.5 text-zinc-900">
          {TYPE_LABEL[question.questionType]}
        </span>
        <span className="rounded bg-zinc-200 px-2 py-0.5 text-zinc-900">
          {REVIEW_LABEL[question.reviewStatus]}
        </span>
        {question.answer && !question.answer.verified && (
          <span className="rounded bg-amber-200 px-2 py-0.5 text-amber-950">
            Đáp án chưa xác nhận
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-sm">
        Môn học
        <select
          className="rounded border px-2 py-2"
          value={subjectId}
          onChange={(e) => setSubjectId(Number(e.target.value))}
          disabled={busy}
        >
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nameVi}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-sm">
        Nội dung
        <textarea
          className="min-h-24 rounded border px-2 py-2"
          value={stem}
          onChange={(e) => setStem(e.target.value)}
          disabled={busy}
        />
      </label>

      {isMcq && (
        <label className="flex flex-col gap-1 text-sm">
          Lựa chọn (mỗi dòng một lựa chọn, dạng &quot;A. nội dung&quot;)
          <textarea
            className="min-h-24 rounded border px-2 py-2"
            value={optionsText}
            onChange={(e) => setOptionsText(e.target.value)}
            disabled={busy}
          />
        </label>
      )}

      <label className="flex flex-col gap-1 text-sm">
        Đáp án
        <input
          className="rounded border px-2 py-2"
          value={answer}
          placeholder={isMcq ? "Chữ cái, ví dụ B" : "Để trống nếu không có"}
          onChange={(e) => setAnswer(e.target.value)}
          disabled={busy}
        />
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => save()}
          disabled={busy}
          className="rounded border px-3 py-2 text-sm disabled:opacity-50"
        >
          {busy ? "Đang lưu..." : "Lưu sửa"}
        </button>
        <button
          type="button"
          onClick={() => save("approved")}
          disabled={busy}
          className="rounded bg-emerald-700 px-3 py-2 text-sm text-white disabled:opacity-50"
        >
          Duyệt
        </button>
        <button
          type="button"
          onClick={() => save("rejected")}
          disabled={busy}
          className="rounded border border-red-600 px-3 py-2 text-sm text-red-700 disabled:opacity-50"
        >
          Từ chối
        </button>
        {question.reviewStatus !== "pending" && (
          <button
            type="button"
            onClick={() => save("pending")}
            disabled={busy}
            className="rounded border px-3 py-2 text-sm disabled:opacity-50"
          >
            Hoàn tác về chờ duyệt
          </button>
        )}
      </div>
    </li>
  );
}

function formatOptions(options: Option[] | null): string {
  return options?.map((o) => `${o.label}. ${o.text}`).join("\n") ?? "";
}

// Trả null nếu định dạng sai, để báo lỗi ngay trên màn hình thay vì gửi lên server.
function parseOptions(text: string): Option[] | null {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const options: Option[] = [];
  for (const line of lines) {
    const match = /^([A-Za-z])[.)]\s*(.+)$/.exec(line);
    if (!match) return null;
    options.push({ label: match[1].toUpperCase(), text: match[2] });
  }
  return options.length >= 2 ? options : null;
}

function readError(data: unknown): string | null {
  if (typeof data === "object" && data !== null && "error" in data) {
    return typeof data.error === "string" ? data.error : null;
  }
  return null;
}

function isQuestionResponse(
  data: unknown,
): data is { question: ReviewQuestion } {
  return typeof data === "object" && data !== null && "question" in data;
}
