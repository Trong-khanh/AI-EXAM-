import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { AppHeader } from "@/components/AppHeader";
import { pageMain } from "@/components/ui";
import { getSessionUserId } from "@/server/auth/current-user";
import { loadAttempt } from "@/server/practice/attempts";
import { AttemptResult } from "./AttemptResult";
import { PracticeRunner } from "./PracticeRunner";

export default function AttemptPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  return (
    <>
      <AppHeader active="practice" />
      <main className={pageMain}>
        <Link
          href="/practice"
          className="-my-2 inline-flex min-h-11 items-center self-start text-sm text-muted hover:text-foreground"
        >
          ← Luyện thi
        </Link>
        <Suspense
          fallback={<p className="text-sm text-muted">Đang tải bài làm...</p>}
        >
          <AttemptContent params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function AttemptContent({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const parsed = z.uuid().safeParse((await params).attemptId);
  if (!parsed.success) notFound();

  const attempt = await loadAttempt(userId, parsed.data);
  if (!attempt) notFound();

  if (attempt.submittedAt && attempt.score) {
    return (
      <AttemptResult questions={attempt.questions} score={attempt.score} />
    );
  }
  return (
    <PracticeRunner
      attemptId={attempt.id}
      questions={attempt.questions.map((q) => ({
        questionId: q.questionId,
        type: q.type,
        stem: q.stem,
        options: q.options,
        answer: q.answer,
        timeSpentS: q.timeSpentS,
      }))}
    />
  );
}
