import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/server/auth/current-user";
import {
  AttemptClosedError,
  InvalidAttemptError,
  NotFoundError,
  saveAnswer,
  saveAnswerSchema,
} from "@/server/practice/attempts";

const paramsSchema = z.object({ id: z.uuid(), questionId: z.uuid() });

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string; questionId: string }> },
) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Cần đăng nhập." }, { status: 401 });
  }

  const ids = paramsSchema.safeParse(await params);
  if (!ids.success) {
    return NextResponse.json({ error: "Mã không hợp lệ." }, { status: 400 });
  }

  const body = saveAnswerSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json(
      { error: body.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
      { status: 400 },
    );
  }

  try {
    await saveAnswer(userId, ids.data.id, ids.data.questionId, body.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof AttemptClosedError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof InvalidAttemptError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("Lỗi lưu câu trả lời", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi lưu câu trả lời." },
      { status: 500 },
    );
  }
}
