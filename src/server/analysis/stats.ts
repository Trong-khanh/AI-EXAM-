import { prisma } from "@/lib/db";
import {
  buildSubjectStats,
  findWeakTopics,
  type StatRow,
  type SubjectStats,
  type WeakTopic,
} from "./tally";

export const DEFAULT_STATS_DAYS = 30;

export type TopicStats = {
  days: number;
  subjects: SubjectStats[];
  weakTopics: WeakTopic[];
};

// Thống kê các bài đã nộp trong `days` ngày gần nhất. Chủ đề lấy theo câu hỏi hiện tại (không theo bản chép lúc nộp),
// để câu được gắn chủ đề muộn hay danh mục sửa sau vẫn được tính đúng chỗ.
export async function getTopicStats(
  userId: string,
  options: { subjectId?: number; days?: number } = {},
): Promise<TopicStats> {
  const days = options.days ?? DEFAULT_STATS_DAYS;
  const subjectId = options.subjectId ?? null;
  // Bài chưa nộp (submitted_at null) bị điều kiện ngày loại luôn. Câu chưa có đáp án đáng tin (is_correct null) không
  // nói gì về năng lực nên bị loại; câu bỏ trống là sai.
  const rows = await prisma.$queryRaw<StatRow[]>`
    SELECT q.subject_id::int AS "subjectId",
           q.topic_id AS "topicId",
           q.question_type::text AS "questionType",
           aa.is_correct AS "isCorrect",
           count(*)::int AS count
    FROM attempt_answers aa
    JOIN attempts a ON a.id = aa.attempt_id
    JOIN questions q ON q.id = aa.question_id
    WHERE a.user_id = ${userId}::uuid
      AND a.submitted_at >= now() - make_interval(days => ${days}::int)
      AND aa.is_correct IS NOT NULL
      AND (${subjectId}::int IS NULL OR q.subject_id = ${subjectId}::int)
    GROUP BY 1, 2, 3, 4
  `;
  const subjectIds = [...new Set(rows.map((r) => r.subjectId))];
  const [subjects, topics] =
    subjectIds.length === 0
      ? [[], []]
      : await Promise.all([
          prisma.subject.findMany({
            where: { id: { in: subjectIds } },
            select: { id: true, nameVi: true },
          }),
          prisma.topic.findMany({
            where: { subjectId: { in: subjectIds } },
            select: {
              id: true,
              subjectId: true,
              code: true,
              nameVi: true,
              parentId: true,
            },
          }),
        ]);
  const stats = buildSubjectStats(rows, subjects, topics);
  return { days, subjects: stats, weakTopics: findWeakTopics(stats) };
}
