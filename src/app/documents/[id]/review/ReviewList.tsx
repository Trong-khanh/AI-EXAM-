"use client";

import { useState } from "react";
import { StartPracticeButton } from "@/app/practice/StartPracticeButton";
import { QuestionStem } from "@/components/QuestionStem";
import {
  alert,
  badge,
  button,
  card,
  input,
  label,
  type Tone,
} from "@/components/ui";
import type { ReviewQuestion } from "@/server/review/questions";

type Subject = { id: number; code: string; nameVi: string };
type Option = { label: string; text: string };
type Status = ReviewQuestion["reviewStatus"];
type Filter = "all" | Status;

const REVIEW: Record<Status, { label: string; tone: Tone }> = {
  pending: { label: "Cần xem lại", tone: "warning" },
  approved: { label: "Trong đề", tone: "success" },
  rejected: { label: "Đã loại", tone: "danger" },
};

const TYPE_LABEL: Record<ReviewQuestion["questionType"], string> = {
  mcq: "Trắc nghiệm",
  true_false_group: "Đúng/sai",
  short_answer: "Trả lời ngắn",
};

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "pending", label: "Cần xem lại" },
  { value: "approved", label: "Trong đề" },
  { value: "rejected", label: "Đã loại" },
];

export function ReviewList({
  documentId,
  ready,
  initial,
  flags,
  subjects,
}: {
  documentId: string;
  // Đề chỉ làm được khi AI đã giải xong.
  ready: boolean;
  initial: ReviewQuestion[];
  flags: Record<string, string[]>;
  subjects: Subject[];
}) {
  const [questions, setQuestions] = useState(initial);
  const [filter, setFilter] = useState<Filter>("all");
  const replace = (updated: ReviewQuestion) =>
    setQuestions((prev) =>
      prev.map((q) => (q.id === updated.id ? updated : q)),
    );

  const counts: Record<Filter, number> = {
    all: questions.length,
    pending: questions.filter((q) => q.reviewStatus === "pending").length,
    approved: questions.filter((q) => q.reviewStatus === "approved").length,
    rejected: questions.filter((q) => q.reviewStatus === "rejected").length,
  };
  const visible = questions
    .map((question, i) => ({ question, number: i + 1 }))
    .filter(
      ({ question }) => filter === "all" || question.reviewStatus === filter,
    );
  const inExam = counts.all - counts.rejected;

  return (
    <div className="flex flex-col gap-4">
      <section className={`${card} flex flex-col gap-3 p-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm text-muted">Số câu trong đề</p>
            <p className="text-2xl font-semibold">{inExam} câu</p>
          </div>
          {ready && inExam > 0 && (
            <StartPracticeButton documentId={documentId} label="Làm đề này" />
          )}
        </div>
        {counts.pending > 0 && (
          <p className="text-sm text-muted">
            {counts.pending} câu có thể bị đọc sai khi quét. Các câu này vẫn nằm
            trong đề; bạn có thể xem và sửa ở mục &quot;Cần xem lại&quot;.
          </p>
        )}
        {!ready && (
          <p className="text-sm text-muted">
            AI đang giải đề và viết lời giải. Đề sẽ làm được khi xử lý xong.
          </p>
        )}
      </section>

      <div
        role="tablist"
        aria-label="Lọc theo trạng thái"
        className="sticky top-14 z-10 -mx-4 flex flex-wrap gap-1.5 bg-background/90 px-4 py-2 backdrop-blur"
      >
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            role="tab"
            aria-selected={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors ${
              filter === f.value
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-line bg-surface text-muted hover:text-foreground"
            }`}
          >
            {f.label}
            <span className="tabular-nums opacity-80">{counts[f.value]}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className={`${card} p-6 text-center text-sm text-muted`}>
          Không có câu nào trong mục này.
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {visible.map(({ question, number }) => (
            <QuestionCard
              key={question.id}
              index={number}
              question={question}
              flags={flags[question.id] ?? []}
              subjects={subjects}
              onSaved={replace}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

const STATUS_BORDER: Record<Status, string> = {
  pending: "border-l-amber-500",
  approved: "border-l-emerald-600",
  rejected: "border-l-red-500",
};

function QuestionCard({
  index,
  question,
  flags,
  subjects,
  onSaved,
}: {
  index: number;
  question: ReviewQuestion;
  flags: string[];
  subjects: Subject[];
  onSaved: (q: ReviewQuestion) => void;
}) {
  const [stem, setStem] = useState(question.stem);
  const [subjectId, setSubjectId] = useState(question.subjectId);
  const [optionsText, setOptionsText] = useState(
    formatOptions(question.options),
  );
  const [answer, setAnswer] = useState(question.answer?.value ?? "");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isMcq = question.questionType === "mcq";

  async function save(reviewStatus?: Status) {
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
        setEditing(true);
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
      if (isQuestionResponse(data)) {
        onSaved(data.question);
        setEditing(false);
      }
    } catch {
      setError("Mất kết nối tới máy chủ. Thử lại.");
    } finally {
      setBusy(false);
    }
  }

  function cancelEdit() {
    setStem(question.stem);
    setSubjectId(question.subjectId);
    setOptionsText(formatOptions(question.options));
    setAnswer(question.answer?.value ?? "");
    setError(null);
    setEditing(false);
  }

  const status = REVIEW[question.reviewStatus];
  const subjectName = subjects.find((s) => s.id === question.subjectId)?.nameVi;
  const correct = question.answer?.value.trim().toUpperCase();

  return (
    <li
      className={`${card} flex flex-col gap-3 border-l-4 p-4 ${STATUS_BORDER[question.reviewStatus]}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Câu {index}</span>
        <span className={badge[status.tone]}>{status.label}</span>
        <span className={badge.neutral}>
          {TYPE_LABEL[question.questionType]}
        </span>
        {subjectName && <span className={badge.neutral}>{subjectName}</span>}
        {question.answer?.source === "ai" && (
          <span className={badge.info}>Đáp án do AI giải</span>
        )}
      </div>

      {question.reviewStatus === "pending" && (
        <ul className="flex flex-col gap-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
          {(flags.length > 0
            ? flags
            : [
                // Lý do lúc gắn cờ không được lưu (không có cột trong schema), nên chỉ nêu các khả năng.
                "Câu này có thể bị đọc sai khi quét, hoặc AI giải ra khác đáp án của đề / chưa giải được.",
              ]
          ).map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}

      {editing ? (
        <div className="flex flex-col gap-3">
          <label className={label}>
            Môn học
            <select
              className={input}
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
          <label className={label}>
            Nội dung
            <textarea
              className={`${input} min-h-28`}
              value={stem}
              onChange={(e) => setStem(e.target.value)}
              disabled={busy}
            />
          </label>
          {isMcq && (
            <label className={label}>
              Lựa chọn
              <span className="text-xs font-normal text-muted">
                Mỗi dòng một lựa chọn, dạng &quot;A. nội dung&quot;
              </span>
              <textarea
                className={`${input} min-h-28`}
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                disabled={busy}
              />
            </label>
          )}
          <label className={label}>
            Đáp án
            <input
              className={input}
              value={answer}
              placeholder={
                isMcq
                  ? "Chữ cái, ví dụ B"
                  : question.questionType === "true_false_group"
                    ? "Ví dụ: Đ S Đ S"
                    : "Để trống nếu không có"
              }
              onChange={(e) => setAnswer(e.target.value)}
              disabled={busy}
            />
          </label>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <QuestionStem stem={question.stem} passageOpen={false} />
          {question.options && (
            <ul className="flex flex-col gap-1.5">
              {question.options.map((o) => {
                const isCorrect = correct === o.label.toUpperCase();
                return (
                  <li
                    key={o.label}
                    className={`flex gap-2 rounded-lg px-3 py-2 text-sm ${
                      isCorrect
                        ? "bg-emerald-50 font-medium text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                        : "bg-subtle"
                    }`}
                  >
                    <span className="font-semibold">{o.label}.</span>
                    <span className="flex-1">{o.text}</span>
                    {isCorrect && <span aria-label="Đáp án">✓</span>}
                  </li>
                );
              })}
            </ul>
          )}
          {!isMcq && (
            <p className="text-sm">
              <span className="text-muted">Đáp án: </span>
              <span className="font-medium">
                {question.answer?.value ?? "Chưa có"}
              </span>
            </p>
          )}
          {isMcq && !question.answer && (
            <p className="text-sm text-muted">Chưa có đáp án.</p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className={alert.danger}>
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        {editing ? (
          <>
            <button
              type="button"
              onClick={() => save()}
              disabled={busy}
              className={button.primary}
            >
              {busy ? "Đang lưu..." : "Lưu"}
            </button>
            <button
              type="button"
              onClick={cancelEdit}
              disabled={busy}
              className={button.ghost}
            >
              Huỷ
            </button>
          </>
        ) : (
          <>
            {question.reviewStatus === "pending" && (
              <button
                type="button"
                onClick={() => save("approved")}
                disabled={busy}
                className={button.primary}
              >
                {busy ? "Đang lưu..." : "Câu này đúng"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing(true)}
              disabled={busy}
              className={button.secondary}
            >
              Sửa
            </button>
            {question.reviewStatus === "rejected" ? (
              <button
                type="button"
                onClick={() => save("approved")}
                disabled={busy}
                className={`${button.ghost} ml-auto`}
              >
                Đưa lại vào đề
              </button>
            ) : (
              <button
                type="button"
                onClick={() => save("rejected")}
                disabled={busy}
                className={`${button.danger} ml-auto`}
              >
                Loại khỏi đề
              </button>
            )}
          </>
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
