import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { badge, card, pageMain, type Tone } from "@/components/ui";
import { REPORT_DAYS, getReportState } from "@/server/analysis/report";
import { getTopicStats } from "@/server/analysis/stats";
import {
  WEAK_MAX_RATIO,
  WEAK_MIN_QUESTIONS,
  ratioOf,
  type StatNode,
  type Tally,
} from "@/server/analysis/tally";
import { getSessionUserId } from "@/server/auth/current-user";
import { ReportPanel } from "./ReportPanel";
import { toClientReportState } from "./report-state";

export default function AnalysisPage() {
  return (
    <>
      <AppHeader active="analysis" />
      <main className={pageMain}>
        <div>
          <h1 className="text-2xl font-semibold">Phân tích</h1>
          <p className="mt-1 text-sm text-muted">
            Kết quả các bài đã nộp, theo môn và chủ đề.
          </p>
        </div>
        <Suspense fallback={<p className="text-sm text-muted">Đang tải...</p>}>
          <AnalysisContent />
        </Suspense>
      </main>
    </>
  );
}

type RatioTone = Extract<Tone, "success" | "warning" | "danger">;

function ratioTone(ratio: number): RatioTone {
  if (ratio >= 0.8) return "success";
  if (ratio >= WEAK_MAX_RATIO) return "warning";
  return "danger";
}

const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;

const barColor: Record<RatioTone, string> = {
  success: "bg-emerald-600",
  warning: "bg-amber-500",
  danger: "bg-red-500",
};

function RatioBar({ ratio }: { ratio: number }) {
  return (
    <div
      aria-hidden
      className="h-1.5 w-full overflow-hidden rounded-full bg-subtle"
    >
      <div
        className={`h-full rounded-full ${barColor[ratioTone(ratio)]}`}
        style={{ width: percent(ratio) }}
      />
    </div>
  );
}

function TallyLine({ tally }: { tally: Tally }) {
  const ratio = ratioOf(tally);
  return (
    <span className="flex shrink-0 items-center gap-2 text-sm text-muted tabular-nums">
      {tally.correct}/{tally.total}
      <span className={badge[ratioTone(ratio)]}>{percent(ratio)}</span>
    </span>
  );
}

function TopicList({ nodes }: { nodes: StatNode[] }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {nodes.map((node) => (
        <li key={node.topicId}>
          <div className="flex items-start justify-between gap-3">
            <span className="min-w-0 text-sm break-words">{node.nameVi}</span>
            <TallyLine tally={node.tally} />
          </div>
          {node.children.length > 0 && (
            <div className="mt-1.5 border-l border-line pl-3">
              <TopicList nodes={node.children} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

async function AnalysisContent() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");
  const [stats, reportState] = await Promise.all([
    getTopicStats(userId),
    getReportState(userId),
  ]);
  const subjectNames = Object.fromEntries(
    stats.subjects.map((s) => [s.subjectId, s.nameVi]),
  );

  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-muted">
          Theo môn · {stats.days} ngày gần nhất
        </h2>
        {stats.subjects.length === 0 ? (
          <div className={`${card} p-6 text-center`}>
            <p className="font-medium">Chưa có bài nộp nào để phân tích</p>
            <p className="mt-1 text-sm text-muted">
              Làm và nộp một đề, kết quả theo môn và chủ đề sẽ hiện ở đây.
            </p>
            <Link
              href="/practice"
              className="mt-3 inline-block text-sm font-medium text-emerald-700 underline dark:text-emerald-400"
            >
              Đi tới Luyện thi
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {stats.subjects.map((subject) => {
              const ratio = ratioOf(subject.tally);
              return (
                <li
                  key={subject.subjectId}
                  className={`${card} flex flex-col gap-3 p-4`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{subject.nameVi}</p>
                      <p className="text-sm text-muted tabular-nums">
                        {subject.tally.correct}/{subject.tally.total} câu đúng
                      </p>
                    </div>
                    <span
                      className={`${badge[ratioTone(ratio)]} px-3 py-1 text-sm tabular-nums`}
                    >
                      {percent(ratio)}
                    </span>
                  </div>
                  <RatioBar ratio={ratio} />
                  {subject.children.length > 0 && (
                    <div className="flex flex-col divide-y divide-line">
                      {subject.children.map((root) => (
                        <details key={root.topicId} className="group py-2">
                          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                            <span className="flex min-w-0 items-center gap-2 font-medium">
                              <span
                                aria-hidden
                                className="text-muted transition-transform group-open:rotate-90"
                              >
                                ›
                              </span>
                              {root.nameVi}
                            </span>
                            <TallyLine tally={root.tally} />
                          </summary>
                          {root.children.length > 0 && (
                            <div className="pt-2 pb-1 pl-5">
                              <TopicList nodes={root.children} />
                            </div>
                          )}
                        </details>
                      ))}
                    </div>
                  )}
                  {subject.unclassified.total > 0 && (
                    <p className="text-sm text-muted">
                      Chưa phân loại chủ đề: {subject.unclassified.correct}/
                      {subject.unclassified.total} câu đúng
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {stats.subjects.length > 0 && (
          <p className="text-xs text-muted">
            Đúng/sai lấy theo lúc chấm bài. Đề không kèm đáp án được chấm bằng
            đáp án do AI giải, nên số liệu có thể sai ở các câu đó.
          </p>
        )}
      </section>

      {stats.subjects.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-muted">Chủ đề cần ôn</h2>
          {stats.weakTopics.length === 0 ? (
            <p className={`${card} p-6 text-center text-sm text-muted`}>
              Chưa có chủ đề nào dưới {percent(WEAK_MAX_RATIO)} (chỉ xét chủ đề
              có từ {WEAK_MIN_QUESTIONS} câu).
            </p>
          ) : (
            <ul className={`${card} flex flex-col divide-y divide-line`}>
              {stats.weakTopics.map((topic) => (
                <li
                  key={topic.topicId}
                  className="flex items-start justify-between gap-3 p-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm break-words">
                      {topic.path.join(" › ")}
                    </p>
                    <p className="text-xs text-muted">
                      {subjectNames[topic.subjectId]}
                    </p>
                  </div>
                  <TallyLine tally={topic.tally} />
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted">
            Chủ đề có từ {WEAK_MIN_QUESTIONS} câu và tỉ lệ điểm dưới{" "}
            {percent(WEAK_MAX_RATIO)}, tính tự động, không dùng AI.
          </p>
        </section>
      )}

      <ReportPanel
        initial={toClientReportState(reportState)}
        days={REPORT_DAYS}
        canRequest={stats.subjects.length > 0}
        subjectNames={subjectNames}
      />
    </>
  );
}
