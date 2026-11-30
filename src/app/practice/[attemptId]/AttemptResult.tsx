"use client";

import Link from "next/link";
import { useState } from "react";
import { QuestionStem } from "@/components/QuestionStem";
import { badge, button, card, type Tone } from "@/components/ui";
import type { UserAnswer } from "@/server/practice/answer-schema";
import type { AttemptQuestion } from "@/server/practice/attempts";
import { parseTrueFalseKey, type AttemptScore } from "@/server/practice/grade";

type Filter = "all" | "wrong" | "right" | "ungraded";

const formatPoints = (n: number) => n.toLocaleString("vi-VN");
const formatScore = (n: number) =>
  n.toLocaleString("vi-VN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function outcome(q: AttemptQuestion): Exclude<Filter, "all"> {
  if (!q.result || q.result.isCorrect === null) return "ungraded";
  return q.result.isCorrect ? "right" : "wrong";
}

const OUTCOME: Record<Exclude<Filter, "all">, { label: string; tone: Tone }> = {
  right: { label: "Đúng", tone: "success" },
  wrong: { label: "Sai", tone: "danger" },
  ungraded: { label: "Chưa có đáp án", tone: "neutral" },
};

const STAT_LABEL: Record<Exclude<Filter, "all">, string> = {
  right: "Đúng",
  wrong: "Sai",
  ungraded: "Chưa chấm",
};

const OUTCOME_BORDER: Record<Exclude<Filter, "all">, string> = {
  right: "border-l-emerald-600",
  wrong: "border-l-red-500",
  ungraded: "border-l-zinc-400",
};

function scoreColor(score: number): string {
  if (score >= 8) return "text-emerald-700 dark:text-emerald-400";
  if (score >= 5) return "text-amber-700 dark:text-amber-400";
  return "text-red-700 dark:text-red-400";
}

export function AttemptResult({
  questions,
  score,
}: {
  questions: AttemptQuestion[];
  score: AttemptScore;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const items = questions.map((q, i) => ({
    q,
    number: i + 1,
    outcome: outcome(q),
  }));
  const count = (f: Exclude<Filter, "all">) =>
    items.filter((it) => it.outcome === f).length;
  const filters: { value: Filter; label: string; count: number }[] = [
    { value: "all", label: "Tất cả", count: items.length },
    { value: "wrong", label: "Sai", count: count("wrong") },
    { value: "right", label: "Đúng", count: count("right") },
    { value: "ungraded", label: "Chưa chấm", count: count("ungraded") },
  ];
  const aiGraded = questions.filter(
    (q) => q.result?.answerSource === "ai",
  ).length;
  const visible = items.filter(
    (it) => filter === "all" || it.outcome === filter,
  );

  return (
    <div className="flex flex-col gap-4">
      <section className={`${card} flex flex-col gap-4 p-5`}>
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted">Điểm (thang 10)</p>
            <p
              className={`text-5xl font-bold tabular-nums ${scoreColor(score.scoreOn10)}`}
            >
              {formatScore(score.scoreOn10)}
            </p>
          </div>
          <p className="text-right text-sm text-muted">
            {formatPoints(score.points)} / {formatPoints(score.maxPoints)}
            <br />
            điểm thô
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-center">
          {(["right", "wrong", "ungraded"] as const).map((f) => (
            <div key={f} className="rounded-lg bg-subtle px-2 py-2">
              <dt className="text-xs text-muted">{STAT_LABEL[f]}</dt>
              <dd className="text-lg font-semibold tabular-nums">{count(f)}</dd>
            </div>
          ))}
        </dl>
        {count("ungraded") > 0 && (
          <p className="text-xs text-muted">
            Câu AI chưa giải được nên chưa có đáp án, được tính 0 điểm.
          </p>
        )}
        {aiGraded > 0 && (
          <p className="text-xs text-muted">
            {aiGraded} câu được chấm bằng đáp án do AI giải (đề không có đáp
            án), có thể sai.
          </p>
        )}
        <Link href="/practice" className={button.secondary}>
          Về trang luyện thi
        </Link>
      </section>

      <div
        role="tablist"
        aria-label="Lọc câu"
        className="sticky top-14 z-10 -mx-4 flex flex-wrap gap-1.5 bg-background/90 px-4 py-2 backdrop-blur"
      >
        {filters.map((f) => (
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
            <span className="tabular-nums opacity-80">{f.count}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className={`${card} p-6 text-center text-sm text-muted`}>
          Không có câu nào trong mục này.
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {visible.map(({ q, number, outcome: o }) => (
            <li
              key={q.questionId}
              className={`${card} flex flex-col gap-3 border-l-4 p-4 ${OUTCOME_BORDER[o]}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">Câu {number}</span>
                <span className={badge[OUTCOME[o].tone]}>
                  {OUTCOME[o].label}
                </span>
                {q.result?.answerSource === "ai" && (
                  <span className={badge.info}>Đáp án AI</span>
                )}
                {q.result?.flagged && (
                  <span className={badge.warning}>Đề có thể bị đọc sai</span>
                )}
                {q.result && (
                  <span className="ml-auto text-sm text-muted tabular-nums">
                    {formatPoints(q.result.points)} /{" "}
                    {formatPoints(q.result.maxPoints)} đ
                  </span>
                )}
              </div>
              <QuestionStem stem={q.stem} passageOpen={false} />
              <AnswerReview question={q} />
              {q.result?.explanation && (
                <ExplanationPanel
                  explanation={q.result.explanation}
                  defaultOpen={o !== "right"}
                />
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

type Explanation = NonNullable<
  NonNullable<AttemptQuestion["result"]>["explanation"]
>;

// Câu sai, bỏ trống hoặc chưa chấm thì mở sẵn lời giải; câu làm đúng thì để người dùng tự mở.
function ExplanationPanel({
  explanation,
  defaultOpen,
}: {
  explanation: Explanation;
  defaultOpen: boolean;
}) {
  return (
    <details
      open={defaultOpen}
      className="group rounded-lg border border-line bg-subtle/60 [&_summary::-webkit-details-marker]:hidden"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium">
        <span>
          Lời giải{" "}
          <span className="font-normal text-muted">
            (do AI viết, có thể sai)
          </span>
        </span>
        <span aria-hidden className="text-muted group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-line px-3 py-3 text-sm leading-relaxed">
        <p className="font-medium">{explanation.summary}</p>
        {explanation.steps.length > 0 && (
          <ol className="flex list-decimal flex-col gap-1 pl-5">
            {explanation.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        )}
        {explanation.options.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {explanation.options.map((o, i) => (
              <li key={`${o.label}-${i}`} className="flex gap-2">
                <span className="font-semibold">{o.label}.</span>
                <span className="flex-1">{o.why}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="rounded-lg bg-surface px-3 py-2">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">
            Ví dụ
          </p>
          <p className="mt-1 whitespace-pre-line">{explanation.example}</p>
        </div>
        <p>
          <span className="font-semibold">Mẹo: </span>
          {explanation.tip}
        </p>
      </div>
    </details>
  );
}

function AnswerReview({ question: q }: { question: AttemptQuestion }) {
  const correct = q.result?.correctAnswer ?? null;

  if (q.type === "mcq" && q.options) {
    const chosen = q.answer && "option" in q.answer ? q.answer.option : null;
    const right = correct?.trim().toUpperCase() ?? null;
    return (
      <div className="flex flex-col gap-1.5">
        <ul className="flex flex-col gap-1.5">
          {q.options.map((o) => {
            const label = o.label.toUpperCase();
            const isRight = right === label;
            const isChosen = chosen?.toUpperCase() === label;
            const tone = isRight
              ? "border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
              : isChosen
                ? "border-red-500 bg-red-50 text-red-900 dark:bg-red-950/60 dark:text-red-200"
                : "border-transparent bg-subtle";
            return (
              <li
                key={o.label}
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${tone}`}
              >
                <span className="font-semibold">{o.label}.</span>
                <span className="flex-1">{o.text}</span>
                {isChosen && (
                  <span className="shrink-0 text-xs font-medium">Bạn chọn</span>
                )}
                {isRight && <span aria-label="Đáp án đúng">✓</span>}
              </li>
            );
          })}
        </ul>
        {!chosen && <p className="text-sm text-muted">Bạn bỏ trống câu này.</p>}
        {!right && (
          <p className="text-sm text-muted">Câu này chưa có đáp án.</p>
        )}
      </div>
    );
  }

  if (q.type === "true_false_group") {
    const given = q.answer && "items" in q.answer ? q.answer.items : [];
    const expected = correct ? parseTrueFalseKey(correct) : null;
    const show = (v: boolean | null | undefined) =>
      v === true ? "Đúng" : v === false ? "Sai" : "—";
    return (
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="py-1 font-medium">Ý</th>
            <th className="py-1 font-medium">Bạn chọn</th>
            <th className="py-1 font-medium">Đáp án</th>
          </tr>
        </thead>
        <tbody>
          {["a", "b", "c", "d"].map((item, i) => {
            const ok = expected ? given[i] === expected[i] : null;
            return (
              <tr key={item} className="border-t border-line">
                <td className="py-2 font-semibold">{item})</td>
                <td
                  className={`py-2 ${
                    ok === true
                      ? "text-emerald-700 dark:text-emerald-400"
                      : ok === false
                        ? "text-red-700 dark:text-red-400"
                        : ""
                  }`}
                >
                  {show(given[i])}
                </td>
                <td className="py-2">{expected ? show(expected[i]) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
      <dt className="text-muted">Bạn trả lời</dt>
      <dd className="font-medium">{formatText(q.answer)}</dd>
      <dt className="text-muted">Đáp án</dt>
      <dd className="font-medium">{correct ?? "Chưa có"}</dd>
    </dl>
  );
}

function formatText(answer: UserAnswer | null): string {
  if (!answer || !("text" in answer) || answer.text.trim() === "") {
    return "Bỏ trống";
  }
  return answer.text;
}
