import { prisma } from "@/lib/db";

export async function listDocuments(userId: string) {
  const rows = await prisma.document.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      originalName: true,
      kind: true,
      status: true,
      sizeBytes: true,
      error: true,
      createdAt: true,
    },
  });
  // BigInt không serialize được sang JSON/React props.
  return rows.map((row) => ({ ...row, sizeBytes: Number(row.sizeBytes) }));
}
