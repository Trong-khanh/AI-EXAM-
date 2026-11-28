import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/server/auth/current-user";
import { createLocalStorage } from "@/server/storage/local-storage";
import { UploadError, saveDocument } from "@/server/documents/save-document";
import { getEnv } from "@/lib/env";
import { MAX_UPLOAD_BYTES } from "@/server/documents/file-types";

const kindSchema = z.enum(["exam", "answer_key", "other"]).default("exam");

export async function POST(req: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Cần đăng nhập." }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Yêu cầu không phải multipart/form-data." },
      { status: 400 },
    );
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Thiếu file tải lên." }, { status: 400 });
  }
  // Kiểm tra kích thước trước khi đọc nội dung vào bộ nhớ.
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "File vượt quá 4 MB." }, { status: 413 });
  }

  const kind = kindSchema.safeParse(form.get("kind") ?? undefined);
  if (!kind.success) {
    return NextResponse.json(
      { error: "Loại tài liệu không hợp lệ." },
      { status: 400 },
    );
  }

  try {
    const data = Buffer.from(await file.arrayBuffer());
    const doc = await saveDocument(
      { userId, filename: file.name, data, kind: kind.data },
      { storage: createLocalStorage(getEnv().STORAGE_DIR) },
    );
    return NextResponse.json(
      { id: doc.id, status: doc.status },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof UploadError) {
      return NextResponse.json(
        { error: err.message, documentId: err.documentId },
        { status: err.status },
      );
    }
    console.error("Lỗi tải tài liệu", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi lưu tài liệu." },
      { status: 500 },
    );
  }
}
