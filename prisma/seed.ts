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
    // Phiên phải ở UTC, lý do ở src/lib/db.ts.
    adapter: new PrismaPg({ connectionString, options: "-c timezone=UTC" }),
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

    // Danh mục xếp cha trước con, nên chủ đề cha luôn có id trước khi gán cho con.
    const topicIds = new Map<string, number>();
    for (const topic of topics) {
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

    // Xoá chủ đề cũ không còn trong danh mục; lặp vì xoá con xong thì cha mới hết bị tham chiếu.
    const stale = { id: { notIn: [...topicIds.values()] } };
    let removed = 0;
    for (;;) {
      const { count } = await prisma.topic.deleteMany({
        where: {
          ...stale,
          questions: { none: {} },
          answers: { none: {} },
          children: { none: {} },
        },
      });
      if (count === 0) break;
      removed += count;
    }
    const kept = await prisma.topic.findMany({
      where: stale,
      select: { code: true },
    });
    if (kept.length > 0) {
      console.warn(
        `Giữ lại ${kept.length} chủ đề cũ vì còn câu hỏi dùng: ${kept.map((t) => t.code).join(", ")}`,
      );
    }

    // Môn không còn trong danh sách chỉ bị xoá khi chưa có chủ đề, câu hỏi hay bài làm nào trỏ tới.
    const staleSubjects = {
      code: { notIn: subjects.map((s) => s.code) },
    };
    const { count: removedSubjects } = await prisma.subject.deleteMany({
      where: {
        ...staleSubjects,
        topics: { none: {} },
        questions: { none: {} },
        attempts: { none: {} },
      },
    });
    const keptSubjects = await prisma.subject.findMany({
      where: staleSubjects,
      select: { code: true },
    });
    if (keptSubjects.length > 0) {
      console.warn(
        `Giữ lại môn cũ vì còn dữ liệu dùng: ${keptSubjects.map((s) => s.code).join(", ")}`,
      );
    }

    const counts = {
      subjects: await prisma.subject.count(),
      topics: await prisma.topic.count(),
    };
    console.log(
      `Seed xong: ${counts.subjects} môn, ${counts.topics} chủ đề (xoá ${removed} chủ đề, ${removedSubjects} môn cũ)`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
