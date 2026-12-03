import { NextResponse } from "next/server";
import { getSessionUserId } from "@/server/auth/current-user";
import {
  InvalidAttemptError,
  createAttempt,
  createAttemptSchema,
} from "@/server/practice/attempts";

export async function POST(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Cần đăng nhập." }, { status: 401 });
  }

  const body = createAttemptSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!body.success) {
    return NextResponse.json(
      { error: body.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
      { status: 400 },
    );
  }

  try {
    const attempt = await createAttempt(userId, body.data);
    return NextResponse.json({ attemptId: attempt.id }, { status: 201 });
  } catch (err) {
    if (err instanceof InvalidAttemptError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("Lỗi tạo lượt làm bài", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi tạo lượt làm bài." },
      { status: 500 },
    );
  }
}
