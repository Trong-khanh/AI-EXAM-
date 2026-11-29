import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/server/auth/current-user";
import {
  InvalidPatchError,
  NotFoundError,
  questionPatchSchema,
  updateQuestion,
} from "@/server/review/questions";

const idSchema = z.uuid();

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Cần đăng nhập." }, { status: 401 });
  }

  const id = idSchema.safeParse((await params).id);
  if (!id.success) {
    return NextResponse.json(
      { error: "Mã câu hỏi không hợp lệ." },
      { status: 400 },
    );
  }

  const body = questionPatchSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!body.success) {
    return NextResponse.json(
      { error: body.error.issues[0]?.message ?? "Dữ liệu không hợp lệ." },
      { status: 400 },
    );
  }

  try {
    const question = await updateQuestion(userId, id.data, body.data);
    return NextResponse.json({ question });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof InvalidPatchError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("Lỗi cập nhật câu hỏi", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi cập nhật câu hỏi." },
      { status: 500 },
    );
  }
}
