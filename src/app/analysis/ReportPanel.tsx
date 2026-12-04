"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { alert, badge, button, card } from "@/components/ui";
import type { ClientReport, ClientReportState } from "./report-state";

const API = "/api/analysis/report";
const POLL_INTERVAL_MS = 5_000;
// Worker thường xong trong vài chục giây; quá lâu thì nhiều khả năng worker không chạy, hỏi tiếp chỉ tốn request.
const POLL_MAX_MS = 3 * 60_000;
const REQUEST_TIMEOUT_MS = 15_000;
// Điện thoại mất sóng vài giây là chuyện thường, nên chỉ ngừng sau vài lần lỗi liên tiếp.
const MAX_TRANSIENT_FAILURES = 3;

const TIMED_OUT_MESSAGE =
  "Báo cáo chưa xong sau 3 phút. Kiểm tra worker (npm run worker) có đang chạy không.";

// Chỉ gọi trong effect, tách ra ngoài component để rule purity không nhầm là gọi khi render.
const clock = () => Date.now();

type Failure = { error: string; status: number | null };

type Fetched =
  { ok: true; state: ClientReportState } | ({ ok: false } & Failure);

// Không có phản hồi (mất mạng, quá giờ) hoặc lỗi máy chủ thì hỏi lại có thể được; lỗi khác như hết phiên thì không.
const isTransient = (status: number | null) => status === null || status >= 500;

type Problem = { message: string; needsLogin: boolean };

const problemFrom = (failure: Failure): Problem => ({
  message: failure.error,
  needsLogin: failure.status === 401,
});

async function fetchState(): Promise<Fetched> {
  try {
    const res = await fetch(API, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const data: unknown = await res.json().catch(() => null);
    if (res.ok && isReportState(data)) return { ok: true, state: data };
    return {
      ok: false,
      error: readField(data, "error") ?? "Không đọc được trạng thái báo cáo.",
      status: res.status,
    };
  } catch {
    return { ok: false, error: "Mất kết nối tới máy chủ.", status: null };
  }
}

export function ReportPanel({
  initial,
  days,
  canRequest,
  subjectNames,
}: {
  initial: ClientReportState;
  days: number;
  canRequest: boolean;
  subjectNames: Record<number, string>;
}) {
  const [state, setState] = useState(initial);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<Problem | null>(null);
  // Lý do đã ngừng tự cập nhật khi báo cáo vẫn đang tạo (quá giờ chờ hoặc lỗi khi hỏi server).
  const [stalled, setStalled] = useState<Problem | null>(null);
  // Tăng để bắt đầu lại lượt chờ 3 phút.
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!state.pending) return;
    const startedAt = clock();
    let cancelled = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const result = await fetchState();
      if (cancelled) return;
      if (result.ok) {
        failures = 0;
        setState(result.state);
        if (!result.state.pending) return;
      } else {
        failures += 1;
        if (!isTransient(result.status) || failures >= MAX_TRANSIENT_FAILURES) {
          setStalled(problemFrom(result));
          return;
        }
      }
      if (clock() - startedAt >= POLL_MAX_MS) {
        setStalled({ message: TIMED_OUT_MESSAGE, needsLogin: false });
        return;
      }
      timer = setTimeout(tick, POLL_INTERVAL_MS);
    };
    timer = setTimeout(tick, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [state.pending, round]);

  async function checkNow() {
    setChecking(true);
    const result = await fetchState();
    setChecking(false);
    if (!result.ok) {
      setStalled(problemFrom(result));
      return;
    }
    setStalled(null);
    setState(result.state);
    setRound((r) => r + 1);
  }

  async function create() {
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await fetch(API, {
        method: "POST",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const data: unknown = await res.json().catch(() => null);
      // "busy": báo cáo đang được tạo từ tab khác, nên chờ như vừa gửi thành công.
      if (res.ok || readField(data, "reason") === "busy") {
        setStalled(null);
        setState((s) => ({ ...s, pending: true, error: null }));
        setRound((r) => r + 1);
        return;
      }
      setNotice(
        problemFrom({
          error: readField(data, "error") ?? "Không tạo được báo cáo.",
          status: res.status,
        }),
      );
    } catch {
      setNotice({
        message: "Mất kết nối tới máy chủ. Thử lại.",
        needsLogin: false,
      });
    } finally {
      setSubmitting(false);
    }
  }

  let buttonLabel = state.report ? "Tạo báo cáo mới" : "Tạo báo cáo";
  if (submitting) buttonLabel = "Đang gửi...";
  if (state.pending) buttonLabel = "Đang tạo...";

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-muted">Báo cáo AI</h2>
      <div className={`${card} flex flex-col gap-4 p-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 basis-56 text-sm text-muted">
            AI đọc số liệu {days} ngày của mọi môn, nhận xét điểm yếu và gợi ý
            kế hoạch ôn. Mỗi lần tạo dùng 1 lượt AI.
          </p>
          <button
            type="button"
            onClick={create}
            disabled={!canRequest || submitting || state.pending}
            className={button.primary}
          >
            {buttonLabel}
          </button>
        </div>
        {!canRequest && (
          <p className="text-sm text-muted">
            Cần có bài nộp trong {days} ngày gần đây mới tạo được báo cáo.
          </p>
        )}
        {notice && (
          <div
            role="alert"
            className={`${alert.danger} flex flex-wrap items-center justify-between gap-2`}
          >
            <span className="min-w-0 flex-1 basis-56 break-words">
              {notice.message}
            </span>
            {notice.needsLogin && (
              <Link href="/login" className={button.secondary}>
                Đăng nhập lại
              </Link>
            )}
          </div>
        )}
        {state.pending &&
          (stalled ? (
            <div
              role="alert"
              className={`${alert.warning} flex flex-wrap items-center justify-between gap-2`}
            >
              <span className="min-w-0 flex-1 basis-56 break-words">
                {stalled.message}
              </span>
              {stalled.needsLogin ? (
                <Link href="/login" className={button.secondary}>
                  Đăng nhập lại
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={checkNow}
                  disabled={checking}
                  className={button.secondary}
                >
                  {checking ? "Đang kiểm tra..." : "Kiểm tra lại"}
                </button>
              )}
            </div>
          ) : (
            <p role="status" className={alert.warning}>
              Đang tạo báo cáo, trang sẽ tự cập nhật khi xong.
            </p>
          ))}
        {!state.pending && state.error && (
          <p role="alert" className={`${alert.danger} break-words`}>
            Lần tạo gần nhất bị lỗi: {state.error}
          </p>
        )}
        {state.report ? (
          <ReportBody report={state.report} subjectNames={subjectNames} />
        ) : (
          !state.pending && (
            <p className="text-sm text-muted">Chưa có báo cáo nào.</p>
          )
        )}
      </div>
    </section>
  );
}

// Giờ cố định theo Việt Nam để máy chủ (Vercel chạy UTC) và trình duyệt hiện giống nhau.
const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  });

// Cột date về tới JS là nửa đêm UTC, nên đọc theo UTC để không lệch ngày.
const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("vi-VN", {
    dateStyle: "short",
    timeZone: "UTC",
  });

function ReportBody({
  report,
  subjectNames,
}: {
  report: ClientReport;
  subjectNames: Record<number, string>;
}) {
  return (
    <article className="flex flex-col gap-4 border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={badge.info}>Do AI viết, chỉ để tham khảo</span>
        <span className="text-xs text-muted">
          Tạo lúc {formatDateTime(report.createdAt)} · số liệu{" "}
          {formatDay(report.periodStart)} – {formatDay(report.periodEnd)}
        </span>
      </div>
      <div>
        <h3 className="font-medium">Nhận xét</h3>
        <p className="mt-1 text-sm break-words whitespace-pre-line">
          {report.summary}
        </p>
      </div>
      {report.weakTopics.length > 0 && (
        <div>
          <h3 className="font-medium">Lời khuyên theo chủ đề</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {report.weakTopics.map((topic) => {
              const subject = subjectNames[topic.subjectId];
              return (
                <li key={topic.topicId} className="rounded-lg bg-subtle p-3">
                  <p className="text-sm font-medium break-words">
                    {topic.path.join(" › ")}
                  </p>
                  <p className="text-xs text-muted tabular-nums">
                    {subject ? `${subject} · ` : ""}
                    {topic.correct}/{topic.total} câu đúng ·{" "}
                    {Math.round(topic.ratio * 100)}% điểm
                  </p>
                  <p className="mt-1 text-sm break-words whitespace-pre-line">
                    {topic.advice}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {report.plan.length > 0 && (
        <div>
          <h3 className="font-medium">Kế hoạch ôn</h3>
          <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-sm">
            {report.plan.map((step, i) => (
              <li key={i} className="break-words">
                {step}
              </li>
            ))}
          </ol>
        </div>
      )}
    </article>
  );
}

function isReportState(data: unknown): data is ClientReportState {
  if (typeof data !== "object" || data === null) return false;
  if (!("pending" in data) || typeof data.pending !== "boolean") return false;
  if (
    !("error" in data) ||
    !(data.error === null || typeof data.error === "string")
  )
    return false;
  if (!("report" in data)) return false;
  const report = data.report;
  if (report === null) return true;
  return (
    typeof report === "object" &&
    "createdAt" in report &&
    typeof report.createdAt === "string" &&
    "periodStart" in report &&
    typeof report.periodStart === "string" &&
    "periodEnd" in report &&
    typeof report.periodEnd === "string" &&
    "summary" in report &&
    typeof report.summary === "string" &&
    "plan" in report &&
    Array.isArray(report.plan) &&
    "weakTopics" in report &&
    Array.isArray(report.weakTopics)
  );
}

function readField(data: unknown, field: "error" | "reason"): string | null {
  if (typeof data !== "object" || data === null) return null;
  const value: unknown = Reflect.get(data, field);
  return typeof value === "string" ? value : null;
}
