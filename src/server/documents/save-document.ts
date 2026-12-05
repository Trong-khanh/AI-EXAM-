import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import {
  MAX_UPLOAD_BYTES,
  detectFileType,
  UnsupportedFileError,
} from "./file-types";
import type { ObjectStorage } from "../storage/object-storage";

export type DocumentKindInput = "exam" | "answer_key" | "other";

export class UploadError extends Error {
  constructor(
    public readonly status: 400 | 409 | 413 | 415,
    message: string,
    public readonly documentId?: string,
  ) {
    super(message);
  }
}

export type SaveInput = {
  userId: string;
  filename: string;
  data: Buffer;
  kind: DocumentKindInput;
};

export type SaveDeps = {
  storage: ObjectStorage;
};

export async function saveDocument(input: SaveInput, deps: SaveDeps) {
  if (input.data.length === 0) {
    throw new UploadError(400, "File rỗng.");
  }
  if (input.data.length > MAX_UPLOAD_BYTES) {
    throw new UploadError(413, "File vượt quá 4 MB.");
  }

  let type;
  try {
    type = detectFileType(input.data, input.filename);
  } catch (err) {
    if (err instanceof UnsupportedFileError)
      throw new UploadError(415, err.message);
    throw err;
  }

  const sha256 = createHash("sha256").update(input.data).digest("hex");

  const existing = await prisma.document.findUnique({
    where: { userId_sha256: { userId: input.userId, sha256 } },
    select: { id: true },
  });
  if (existing) {
    throw new UploadError(
      409,
      "File này đã được tải lên trước đó.",
      existing.id,
    );
  }

  const storageKey = `${input.userId}/${sha256}.${type.ext}`;
  await deps.storage.put(storageKey, input.data);

  // Không xóa file khi ghi DB lỗi: hai lần upload đồng thời cùng nội dung dùng chung
  // một khóa, xóa ở đây có thể làm hỏng file của lần còn lại. File mồ côi thì vô hại.
  try {
    const document = await prisma.$transaction(async (tx) => {
      const doc = await tx.document.create({
        data: {
          userId: input.userId,
          originalName: sanitizeName(input.filename),
          mimeType: type.mimeType,
          sizeBytes: BigInt(input.data.length),
          storageKey,
          sha256,
          kind: input.kind,
          status: "uploaded",
        },
        select: { id: true, status: true },
      });
      await tx.job.create({
        data: { type: "extract", payload: { documentId: doc.id } },
      });
      return doc;
    });
    return document;
  } catch (err) {
    if (isUniqueViolation(err)) {
      const dup = await prisma.document.findUnique({
        where: { userId_sha256: { userId: input.userId, sha256 } },
        select: { id: true },
      });
      throw new UploadError(409, "File này đã được tải lên trước đó.", dup?.id);
    }
    throw err;
  }
}

function sanitizeName(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "tai-lieu";
  return base.replace(/[\u0000-\u001f]/g, "").slice(0, 200) || "tai-lieu";
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: string }).code === "P2002"
  );
}
