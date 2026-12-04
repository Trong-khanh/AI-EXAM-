import { randomUUID } from "node:crypto";
import { afterAll } from "vitest";
import { prisma } from "@/lib/db";

// Mọi dữ liệu test đều có email/loại job đánh dấu rõ, để dọn đúng phần của test và không đụng dữ liệu khác.
const createdUserIds: string[] = [];

export async function createTestUser(): Promise<string> {
  const user = await prisma.user.create({
    data: { email: `it-${randomUUID()}@test.invalid` },
    select: { id: true },
  });
  createdUserIds.push(user.id);
  return user.id;
}

export async function createTestDocument(
  userId: string,
  overrides: {
    sha256?: string;
    status?: "uploaded" | "parsing" | "ready";
  } = {},
): Promise<string> {
  const doc = await prisma.document.create({
    data: {
      userId,
      originalName: "de-thu.pdf",
      mimeType: "application/pdf",
      sizeBytes: BigInt(100),
      storageKey: `${userId}/${randomUUID()}.pdf`,
      sha256:
        overrides.sha256 ?? randomUUID().replaceAll("-", "").padEnd(64, "0"),
      kind: "exam",
      status: overrides.status ?? "uploaded",
    },
    select: { id: true },
  });
  return doc.id;
}

export async function englishSubjectId(): Promise<number> {
  const subject = await prisma.subject.findUniqueOrThrow({
    where: { code: "ENG" },
    select: { id: true },
  });
  return subject.id;
}

async function cleanup(): Promise<void> {
  if (createdUserIds.length === 0) return;
  const docs = await prisma.document.findMany({
    where: { userId: { in: createdUserIds } },
    select: { id: true },
  });
  const docIds = docs.map((d) => d.id);
  await prisma.$executeRaw`
    DELETE FROM jobs
    WHERE type = 'it-test'
       OR payload->>'documentId' = ANY(${docIds}::text[])
       OR payload->>'userId' = ANY(${createdUserIds}::text[])
  `;
  await prisma.aiReport.deleteMany({
    where: { userId: { in: createdUserIds } },
  });
  // attempt_answers tham chiếu questions không cascade, nên xoá lượt làm bài trước.
  await prisma.attempt.deleteMany({
    where: { userId: { in: createdUserIds } },
  });
  await prisma.question.deleteMany({ where: { documentId: { in: docIds } } });
  await prisma.document.deleteMany({ where: { id: { in: docIds } } });
  await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  createdUserIds.length = 0;
}

afterAll(cleanup);
