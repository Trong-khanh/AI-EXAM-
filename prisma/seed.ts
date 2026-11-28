import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { subjects, topics } from "./seed-data";

// Chạy lặp lại an toàn: upsert theo mã, không tạo bản sao.
async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Thiếu DATABASE_URL: không thể chạy seed");
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    for (const subject of subjects) {
      await prisma.subject.upsert({
        where: { code: subject.code },
        update: { nameVi: subject.nameVi },
        create: subject,
      });
    }

    const subjectIds = new Map(
      (await prisma.subject.findMany({ select: { id: true, code: true } })).map(
        (s) => [s.code, s.id],
      ),
    );

    // Chủ đề cha phải được tạo trước để lấy id gán cho chủ đề con.
    const topicIds = new Map<string, number>();
    const ordered = [
      ...topics.filter((t) => !t.parentCode),
      ...topics.filter((t) => t.parentCode),
    ];
    for (const topic of ordered) {
      const subjectId = subjectIds.get(topic.subjectCode);
      if (subjectId === undefined) {
        throw new Error(`Không tìm thấy môn ${topic.subjectCode}`);
      }
      const parentId = topic.parentCode
        ? topicIds.get(`${topic.subjectCode}:${topic.parentCode}`)
        : undefined;
      if (topic.parentCode && parentId === undefined) {
        throw new Error(`Không tìm thấy chủ đề cha ${topic.parentCode}`);
      }
      const saved = await prisma.topic.upsert({
        where: { subjectId_code: { subjectId, code: topic.code } },
        update: { nameVi: topic.nameVi, parentId: parentId ?? null },
        create: {
          subjectId,
          code: topic.code,
          nameVi: topic.nameVi,
          parentId: parentId ?? null,
        },
      });
      topicIds.set(`${topic.subjectCode}:${topic.code}`, saved.id);
    }

    const counts = {
      subjects: await prisma.subject.count(),
      topics: await prisma.topic.count(),
    };
    console.log(`Seed xong: ${counts.subjects} môn, ${counts.topics} chủ đề`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
