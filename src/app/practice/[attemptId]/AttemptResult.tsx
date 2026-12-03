import type { UserAnswer } from "@/server/practice/answer-schema";
import type { AttemptQuestion } from "@/server/practice/attempts";
import type { AttemptScore } from "@/server/practice/grade";

const formatPoints = (n: number) => n.toLocaleString("vi-VN");

function formatAnswer(answer: UserAnswer | null): string {
  if (!answer) return "Bỏ trống";
  if ("option" in answer) return answer.option.toUpperCase();
  if ("items" in answer) {
    return answer.items
      .map(
        (v, i) =>
          `${String.fromCharCode(97 + i)}) ${v === null ? "—" : v ? "Đ" : "S"}`,
      )
      .join("  ");
  }
  return answer.text.trim() === "" ? "Bỏ trống" : answer.text;
}

function statusOf(q: AttemptQuestion) {
  if (!q.result || q.result.isCorrect === null) {
    return { label: "Chưa có đáp án", className: "bg-zinc-200 text-zinc-900" };
  }
  if (q.result.isCorrect) {
    return { label: "Đúng", className: "bg-emerald-200 text-emerald-950" };
  }
  return { label: "Sai", className: "bg-red-200 text-red-950" };
}

export function AttemptResult({
  questions,
  score,
}: {
  questions: AttemptQuestion[];
  score: AttemptScore;
}) {
  const ungraded = questions.filter((q) => q.result?.isCorrect === null).length;

  return (
    <>
      <header className="flex flex-col gap-1 rounded-lg border p-4">
        <h1 className="text-xl font-semibold">Kết quả</h1>
        <p className="text-3xl font-semibold">
          {score.scoreOn10.toFixed(2)}{" "}
          <span className="text-base font-normal">/ 10</span>
        </p>
        <p className="text-sm text-zinc-600">
          {formatPoints(score.points)} / {formatPoints(score.maxPoints)} điểm ·
          đúng {score.correct}/{score.total} câu
        </p>
        {ungraded > 0 && (
          <p className="text-sm text-amber-800">
            {ungraded} câu chưa có đáp án đã duyệt nên được 0 điểm.
          </p>
        )}
      </header>

      <ol className="flex flex-col gap-3">
        {questions.map((q, i) => {
          const status = statusOf(q);
          return (
            <li
              key={q.questionId}
              className="flex flex-col gap-2 rounded-lg border p-4 text-sm"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium">Câu {i + 1}</span>
                <span className={`rounded px-2 py-0.5 ${status.className}`}>
                  {status.label}
                </span>
                {q.result && (
                  <span className="text-zinc-600">
                    {formatPoints(q.result.points)} /{" "}
                    {formatPoints(q.result.maxPoints)} điểm
                  </span>
                )}
              </div>
              <p className="whitespace-pre-wrap">{q.stem}</p>
              {q.options && (
                <ul className="flex flex-col gap-1">
                  {q.options.map((o) => (
                    <li key={o.label}>
                      {o.label}. {o.text}
                    </li>
                  ))}
                </ul>
              )}
              <p>
                Bạn chọn:{" "}
                <span className="font-medium">{formatAnswer(q.answer)}</span>
              </p>
              <p>
                Đáp án:{" "}
                <span className="font-medium">
                  {q.result?.correctAnswer ?? "Chưa có"}
                </span>
              </p>
            </li>
          );
        })}
      </ol>
    </>
  );
}
