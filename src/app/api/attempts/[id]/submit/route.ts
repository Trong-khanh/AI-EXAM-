import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/server/auth/current-user";
import {
  AttemptClosedError,
  NotFoundError,
  submitAttempt,
} from "@/server/practice/attempts";

const idSchema = z.uuid();

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Cần đăng nhập." }, { status: 401 });
  }

  const id = idSchema.safeParse((await params).id);
  if (!id.success) {
    return NextResponse.json(
      { error: "Mã lượt làm bài không hợp lệ." },
      { status: 400 },
    );
  }

  try {
    const score = await submitAttempt(userId, id.data);
    return NextResponse.json({ score });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof AttemptClosedError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    console.error("Lỗi nộp bài", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi nộp bài." },
      { status: 500 },
    );
  }
}
