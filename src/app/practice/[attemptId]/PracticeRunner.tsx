"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { UserAnswer } from "@/server/practice/answer-schema";
import { QuestionStem } from "@/components/QuestionStem";
import { alert, badge, button, card, input, label } from "@/components/ui";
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

const TYPE_LABEL: Record<QuestionType, string> = {
  mcq: "Trắc nghiệm",
  true_false_group: "Đúng/sai",
  short_answer: "Trả lời ngắn",
};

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
  const [showGrid, setShowGrid] = useState(false);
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
  const total = questions.length;
  const answeredCount = answers.filter(isAnswered).length;
  const isLast = index === total - 1;

  return (
    <div className="flex flex-col gap-4 pb-28">
      <section className={`${card} flex flex-col gap-3 p-4`}>
        <div className="flex items-center justify-between gap-3 text-sm">
          <p>
            <span className="text-lg font-semibold">Câu {index + 1}</span>
            <span className="text-muted"> / {total}</span>
          </p>
          <p className="text-muted">
            Đã làm{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {answeredCount}/{total}
            </span>
          </p>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-subtle"
          role="progressbar"
          aria-label="Số câu đã làm"
          aria-valuenow={answeredCount}
          aria-valuemin={0}
          aria-valuemax={total}
        >
          <div
            className="h-full rounded-full bg-emerald-600 transition-[width]"
            style={{ width: `${(answeredCount / Math.max(1, total)) * 100}%` }}
          />
        </div>
        <button
          type="button"
          onClick={() => setShowGrid((v) => !v)}
          aria-expanded={showGrid}
          aria-controls="question-grid"
          className="-mx-2 flex min-h-11 items-center justify-between rounded-lg px-2 text-sm font-medium text-muted transition-colors hover:bg-subtle hover:text-foreground"
        >
          Danh sách câu
          <span aria-hidden>{showGrid ? "▴" : "▾"}</span>
        </button>
        {showGrid && (
          <nav
            id="question-grid"
            aria-label="Danh sách câu"
            className="grid grid-cols-6 gap-2 sm:grid-cols-10"
          >
            {questions.map((q, i) => (
              <button
                key={q.questionId}
                type="button"
                onClick={() => {
                  setShowGrid(false);
                  void goTo(i);
                }}
                disabled={busy}
                aria-current={i === index ? "step" : undefined}
                aria-label={`Câu ${i + 1}${isAnswered(answers[i]) ? ", đã làm" : ""}`}
                className={`h-11 rounded-lg border text-sm font-medium tabular-nums transition-colors disabled:opacity-50 ${
                  i === index
                    ? "border-2 border-emerald-600 text-foreground"
                    : isAnswered(answers[i])
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-line bg-surface text-muted hover:text-foreground"
                }`}
              >
                {i + 1}
              </button>
            ))}
          </nav>
        )}
      </section>

      <section className={`${card} flex flex-col gap-4 p-4 sm:p-6`}>
        <span className={`${badge.neutral} self-start`}>
          {TYPE_LABEL[question.type]}
        </span>
        <QuestionStem key={question.questionId} stem={question.stem} />

        {question.type === "mcq" && (
          <fieldset className="flex flex-col gap-2" disabled={busy}>
            <legend className="sr-only">Chọn đáp án</legend>
            {(question.options ?? []).map((o) => (
              <label
                key={o.label}
                className="group flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface p-3 transition-colors hover:border-emerald-600 has-checked:border-emerald-600 has-checked:bg-emerald-50 has-focus-visible:outline-2 has-focus-visible:outline-emerald-600 dark:has-checked:bg-emerald-950/60"
              >
                <input
                  type="radio"
                  name={`q-${question.questionId}`}
                  className="sr-only"
                  checked={
                    answer !== null &&
                    "option" in answer &&
                    answer.option === o.label
                  }
                  onChange={() => setAnswer({ option: o.label }, true)}
                />
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line text-sm font-semibold text-muted group-has-checked:border-emerald-600 group-has-checked:bg-emerald-600 group-has-checked:text-white">
                  {o.label}
                </span>
                <span className="flex-1 leading-snug">{o.text}</span>
              </label>
            ))}
          </fieldset>
        )}

        {question.type === "true_false_group" && (
          <fieldset className="flex flex-col gap-2" disabled={busy}>
            <legend className="mb-1 text-sm text-muted">
              Chọn Đúng hoặc Sai cho từng ý
            </legend>
            {TF_LABELS.map((item, i) => {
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
                <div key={item} className="flex items-center gap-3">
                  <span className="w-6 font-semibold">{item})</span>
                  <div
                    role="group"
                    aria-label={`Ý ${item}`}
                    className="grid flex-1 grid-cols-2 gap-2"
                  >
                    {[true, false].map((value) => {
                      const selected = items[i] === value;
                      return (
                        <button
                          key={String(value)}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => choose(value)}
                          className={`min-h-11 rounded-lg border text-sm font-medium transition-colors ${
                            selected
                              ? value
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-foreground bg-foreground text-background"
                              : "border-line bg-surface text-muted hover:text-foreground"
                          }`}
                        >
                          {value ? "Đúng" : "Sai"}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </fieldset>
        )}

        {question.type === "short_answer" && (
          <label className={label}>
            Câu trả lời của bạn
            <input
              className={input}
              value={answer !== null && "text" in answer ? answer.text : ""}
              maxLength={200}
              disabled={busy}
              placeholder="Nhập đáp án"
              autoComplete="off"
              onChange={(e) => setAnswer({ text: e.target.value }, false)}
              onBlur={(e) => void persist(index, { text: e.target.value })}
            />
            <span className="text-xs font-normal text-muted">
              Số thập phân dùng dấu phẩy hay dấu chấm đều được.
            </span>
          </label>
        )}

        <div aria-live="polite" className="min-h-5 text-sm">
          {error ? (
            <p className={alert.danger}>{error}</p>
          ) : saving ? (
            <p className="text-muted">Đang lưu...</p>
          ) : null}
        </div>
      </section>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-3xl gap-2 px-4 py-3">
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            disabled={busy || index === 0}
            aria-label="Câu trước"
            className={`${button.secondary} px-4`}
          >
            ←
          </button>
          {isLast ? (
            <button
              type="button"
              onClick={submit}
              disabled={busy}
              className={`${button.primary} flex-1`}
            >
              {submitting ? "Đang nộp..." : "Nộp bài"}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => goTo(index + 1)}
                disabled={busy}
                className={`${button.secondary} flex-1`}
              >
                Câu sau →
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={busy}
                className={button.primary}
              >
                {submitting ? "Đang nộp..." : "Nộp bài"}
              </button>
            </>
          )}
        </div>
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
