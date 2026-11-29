import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUserId } from "@/server/auth/current-user";
import { listAttempts, listPracticeSubjects } from "@/server/practice/attempts";
import { StartPracticeButton } from "./StartPracticeButton";

export default function PracticePage() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Luyện thi</h1>
        <Link href="/documents" className="text-sm text-zinc-600 underline">
          Tài liệu
        </Link>
      </header>
      <Suspense fallback={<p className="text-sm text-zinc-600">Đang tải...</p>}>
        <PracticeContent />
      </Suspense>
    </main>
  );
}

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
        <h2 className="text-lg font-medium">Luyện theo môn</h2>
        {subjects.length === 0 ? (
          <p className="text-sm text-zinc-600">
            Chưa có câu hỏi đã duyệt. Hãy duyệt câu ở trang tài liệu trước.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {subjects.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
              >
                <span className="text-sm">
                  {s.nameVi}{" "}
                  <span className="text-zinc-600">({s.count} câu)</span>
                </span>
                <StartPracticeButton subjectId={s.id} label="Bắt đầu" />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Các lượt đã làm</h2>
        {attempts.length === 0 ? (
          <p className="text-sm text-zinc-600">Chưa có lượt làm bài nào.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {attempts.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/practice/${a.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm hover:bg-zinc-50"
                >
                  <span>
                    {a.subjectName ?? "Nhiều môn"} · {a.questionCount} câu ·{" "}
                    {a.startedAt.toLocaleString("vi-VN")}
                  </span>
                  <span className="font-medium">
                    {a.submittedAt === null
                      ? "Đang làm"
                      : `${(a.score ?? 0).toFixed(2)} / 10`}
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
