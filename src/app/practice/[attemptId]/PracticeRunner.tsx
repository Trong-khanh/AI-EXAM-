"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { UserAnswer } from "@/server/practice/answer-schema";
import type { QuestionType } from "@/server/practice/grade";

type RunnerQuestion = {
  questionId: string;
  type: QuestionType;
  stem: string;
  options: { label: string; text: string }[] | null;
  answer: UserAnswer | null;
  timeSpentS: number;
};

const TF_LABELS = ["a", "b", "c", "d"];

// Chỉ gọi trong effect và event handler; tách ra ngoài component để rule purity không nhầm là gọi khi render.
const clock = () => Date.now();

function isAnswered(answer: UserAnswer | null): boolean {
  if (!answer) return false;
  if ("option" in answer) return answer.option !== "";
  if ("items" in answer) return answer.items.some((v) => v !== null);
  return answer.text.trim() !== "";
}

export function PracticeRunner({
  attemptId,
  questions,
}: {
  attemptId: string;
  questions: RunnerQuestion[];
}) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState(() => questions.map((q) => q.answer));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Thời gian là số liệu phụ, giữ trong ref (mili giây) để không render lại mỗi giây và không mất phần lẻ khi làm tròn.
  const timesMs = useRef(questions.map((q) => q.timeSpentS * 1000));
  const enteredAt = useRef(0);

  useEffect(() => {
    enteredAt.current = clock();
  }, [index]);

  function flushTime(i: number): number {
    const now = clock();
    timesMs.current[i] += now - enteredAt.current;
    enteredAt.current = now;
    return Math.round(timesMs.current[i] / 1000);
  }

  // Xếp các lần lưu nối tiếp nhau, để lần chọn sau không bị lần chọn trước ghi đè khi về server sai thứ tự.
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const pending = useRef(0);

  function persist(i: number, answer: UserAnswer | null): Promise<boolean> {
    const timeSpentS = flushTime(i);
    pending.current += 1;
    setSaving(true);
    const run = queue.current.then(() => send(i, answer, timeSpentS));
    queue.current = run;
    return run.finally(() => {
      pending.current -= 1;
      if (pending.current === 0) setSaving(false);
    });
  }

  async function send(
    i: number,
    answer: UserAnswer | null,
    timeSpentS: number,
  ): Promise<boolean> {
    setError(null);
    try {
      const res = await fetch(
        `/api/attempts/${attemptId}/answers/${questions[i].questionId}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answer, timeSpentS }),
        },
      );
      if (!res.ok) {
        const data: unknown = await res.json().catch(() => null);
        setError(readError(data) ?? `Không lưu được câu ${i + 1}.`);
        if (res.status === 409) router.refresh();
        return false;
      }
      return true;
    } catch {
      setError(`Mất kết nối, câu ${i + 1} chưa được lưu.`);
      return false;
    }
  }

  function setAnswer(answer: UserAnswer | null, save: boolean) {
    setAnswers((prev) => prev.map((a, i) => (i === index ? answer : a)));
    if (save) void persist(index, answer);
  }

  async function goTo(next: number) {
    if (next === index) return;
    // Lưu khi rời câu để ghi cả thời gian và câu trả lời ngắn đang gõ dở; lưu lỗi thì ở lại để không mất bài.
    if (await persist(index, answers[index])) setIndex(next);
  }

  async function submit() {
    const unanswered = answers.filter((a) => !isAnswered(a)).length;
    const message =
      unanswered > 0
        ? `Còn ${unanswered} câu chưa trả lời, các câu này được 0 điểm. Nộp bài?`
        : "Nộp bài? Sau khi nộp không sửa được nữa.";
    if (!window.confirm(message)) return;

    setSubmitting(true);
    const saved = await persist(index, answers[index]);
    if (!saved) {
      setSubmitting(false);
      return;
    }
    try {
      const res = await fetch(`/api/attempts/${attemptId}/submit`, {
        method: "POST",
      });
      // 409: đã nộp ở tab khác, vẫn tải lại để xem kết quả.
      if (!res.ok && res.status !== 409) {
        const data: unknown = await res.json().catch(() => null);
        setError(readError(data) ?? "Không nộp được bài. Thử lại.");
        setSubmitting(false);
        return;
      }
      router.refresh();
    } catch {
      setError("Mất kết nối tới máy chủ. Thử lại.");
      setSubmitting(false);
    }
  }

  const question = questions[index];
  const answer = answers[index];
  const busy = submitting;

  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Danh sách câu" className="flex flex-wrap gap-1">
        {questions.map((q, i) => (
          <button
            key={q.questionId}
            type="button"
            onClick={() => goTo(i)}
            disabled={busy}
            aria-current={i === index ? "step" : undefined}
            className={`h-9 w-9 rounded border text-sm disabled:opacity-50 ${
              i === index
                ? "border-zinc-900 font-semibold"
                : isAnswered(answers[i])
                  ? "bg-emerald-100 text-emerald-950"
                  : ""
            }`}
          >
            {i + 1}
          </button>
        ))}
      </nav>

      <section className="flex flex-col gap-3 rounded-lg border p-4">
        <p className="text-xs font-medium">
          Câu {index + 1}/{questions.length}
        </p>
        <p className="whitespace-pre-wrap text-sm">{question.stem}</p>

        {question.type === "mcq" && (
          <fieldset className="flex flex-col gap-2" disabled={busy}>
            <legend className="sr-only">Chọn đáp án</legend>
            {(question.options ?? []).map((o) => (
              <label
                key={o.label}
                className="flex cursor-pointer items-start gap-2 rounded border p-2 text-sm has-checked:border-emerald-700 has-checked:bg-emerald-50"
              >
                <input
                  type="radio"
                  name={`q-${question.questionId}`}
                  className="mt-1"
                  checked={
                    answer !== null &&
                    "option" in answer &&
                    answer.option === o.label
                  }
                  onChange={() => setAnswer({ option: o.label }, true)}
                />
                <span>
                  <span className="font-medium">{o.label}.</span> {o.text}
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {question.type === "true_false_group" && (
          <fieldset className="flex flex-col gap-2" disabled={busy}>
            <legend className="sr-only">Đúng hoặc sai cho từng ý</legend>
            {TF_LABELS.map((label, i) => {
              const items =
                answer !== null && "items" in answer
                  ? answer.items
                  : [null, null, null, null];
              const choose = (value: boolean) =>
                setAnswer(
                  { items: items.map((v, j) => (j === i ? value : v)) },
                  true,
                );
              return (
                <div
                  key={label}
                  className="flex flex-wrap items-center gap-3 text-sm"
                >
                  <span className="w-6 font-medium">{label})</span>
                  {[true, false].map((value) => (
                    <label
                      key={String(value)}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="radio"
                        name={`q-${question.questionId}-${label}`}
                        checked={items[i] === value}
                        onChange={() => choose(value)}
                      />
                      {value ? "Đúng" : "Sai"}
                    </label>
                  ))}
                </div>
              );
            })}
          </fieldset>
        )}

        {question.type === "short_answer" && (
          <label className="flex flex-col gap-1 text-sm">
            Câu trả lời
            <input
              className="rounded border px-2 py-2"
              value={answer !== null && "text" in answer ? answer.text : ""}
              maxLength={200}
              disabled={busy}
              onChange={(e) => setAnswer({ text: e.target.value }, false)}
              onBlur={(e) => void persist(index, { text: e.target.value })}
            />
          </label>
        )}

        <p className="min-h-5 text-xs" aria-live="polite">
          {error ? (
            <span className="text-red-600">{error}</span>
          ) : saving ? (
            <span className="text-zinc-600">Đang lưu...</span>
          ) : null}
        </p>
      </section>

      <div className="flex flex-wrap justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            disabled={busy || index === 0}
            className="rounded border px-3 py-2 text-sm disabled:opacity-50"
          >
            ← Câu trước
          </button>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            disabled={busy || index === questions.length - 1}
            className="rounded border px-3 py-2 text-sm disabled:opacity-50"
          >
            Câu sau →
          </button>
        </div>
        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="rounded bg-emerald-700 px-3 py-2 text-sm text-white disabled:opacity-50"
        >
          {submitting ? "Đang nộp..." : "Nộp bài"}
        </button>
      </div>
    </div>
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
