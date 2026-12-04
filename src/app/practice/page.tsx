import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { badge, card, pageMain, type Tone } from "@/components/ui";
import { getSessionUserId } from "@/server/auth/current-user";
import { listAttempts, listPracticeSubjects } from "@/server/practice/attempts";
import { StartPracticeButton } from "./StartPracticeButton";

export default function PracticePage() {
  return (
    <>
      <AppHeader active="practice" />
      <main className={pageMain}>
        <div>
          <h1 className="text-2xl font-semibold">Luyện thi</h1>
          <p className="mt-1 text-sm text-muted">
            Làm đề đã tải lên và xem lại lời giải.
          </p>
        </div>
        <Suspense fallback={<p className="text-sm text-muted">Đang tải...</p>}>
          <PracticeContent />
        </Suspense>
      </main>
    </>
  );
}

function scoreTone(score: number): Tone {
  if (score >= 8) return "success";
  if (score >= 5) return "warning";
  return "danger";
}

const formatScore = (n: number) =>
  n.toLocaleString("vi-VN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

async function PracticeContent() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");
  const [subjects, attempts] = await Promise.all([
    listPracticeSubjects(userId),
    listAttempts(userId),
  ]);

  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-muted">Luyện theo môn</h2>
        {subjects.length === 0 ? (
          <div className={`${card} p-6 text-center`}>
            <p className="font-medium">Chưa có đề nào sẵn sàng</p>
            <p className="mt-1 text-sm text-muted">
              Tải đề lên ở trang Tài liệu; đề làm được khi AI xử lý xong.
            </p>
            <Link
              href="/documents"
              className="mt-3 inline-block text-sm font-medium text-emerald-700 underline dark:text-emerald-400"
            >
              Đi tới Tài liệu
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {subjects.map((s) => (
              <li
                key={s.id}
                className={`${card} flex items-center justify-between gap-3 p-4`}
              >
                <div>
                  <p className="font-medium">{s.nameVi}</p>
                  <p className="text-sm text-muted">{s.count} câu</p>
                </div>
                <StartPracticeButton subjectId={s.id} label="Bắt đầu" />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-muted">Lịch sử làm bài</h2>
        {attempts.length === 0 ? (
          <p className={`${card} p-6 text-center text-sm text-muted`}>
            Chưa có lượt làm bài nào.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {attempts.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/practice/${a.id}`}
                  className={`${card} flex items-center gap-3 p-4 transition-colors hover:border-emerald-600`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {a.subjectName ?? "Nhiều môn"} · {a.questionCount} câu
                    </p>
                    <p className="text-sm text-muted">
                      {a.startedAt.toLocaleString("vi-VN", {
                        dateStyle: "short",
                        timeStyle: "short",
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </p>
                  </div>
                  {a.submittedAt === null ? (
                    <span className={badge.info}>Đang làm</span>
                  ) : (
                    <span
                      className={`${badge[scoreTone(a.score ?? 0)]} px-3 py-1 text-sm tabular-nums`}
                    >
                      {formatScore(a.score ?? 0)}
                    </span>
                  )}
                  <span aria-hidden className="text-xl text-muted">
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
