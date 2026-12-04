import { z } from "zod";
import { prisma } from "@/lib/db";
import { aiCallsToday } from "@/server/ai/budget";
import {
  requestCompletion,
  type DeepSeekRequest,
  type JsonCompletion,
} from "@/server/ai/deepseek";
import {
  REPORT_PROMPT_VERSION,
  buildReportInput,
  buildReportSystemPrompt,
  buildReportUserPrompt,
  parseReportResponse,
} from "@/server/ai/report-prompt";
import { PermanentJobError } from "@/server/jobs/errors";
import { enqueueJob } from "@/server/jobs/queue";
import { getTopicStats } from "./stats";
import { listLeaves } from "./tally";

export const REPORT_JOB_TYPE = "report";
// Báo cáo luôn gồm mọi môn trong 30 ngày: ai_reports không lưu môn, và một báo cáo nhìn được toàn cảnh.
export const REPORT_DAYS = 30;
// Tắt suy luận nên câu trả lời ngắn; giới hạn để một lần lỗi không tốn nhiều token.
const REPORT_MAX_TOKENS = 4096;
const REPORT_TIMEOUT_MS = 90_000;

export const LIMIT_MESSAGE =
  "Đã dùng hết lượt AI hôm nay, hãy thử lại sau 0 giờ.";

export type ReportRefusal = "busy" | "no_data" | "no_new_data" | "limit";

const REFUSAL_MESSAGES: Record<ReportRefusal, string> = {
  busy: "Báo cáo đang được tạo, hãy chờ một chút.",
  no_data: `Chưa có bài đã nộp trong ${REPORT_DAYS} ngày gần đây để phân tích.`,
  no_new_data:
    "Chưa có bài nộp mới kể từ báo cáo trước, nên báo cáo sẽ không khác.",
  limit: LIMIT_MESSAGE,
};

export class ReportRequestError extends Error {
  constructor(readonly reason: ReportRefusal) {
    super(REFUSAL_MESSAGES[reason]);
  }
}

const activeStatuses = ["queued", "running"] as const;

const userJobs = (userId: string) => ({
  type: REPORT_JOB_TYPE,
  payload: { path: ["userId"], equals: userId },
});

// Xếp job tạo báo cáo; từ chối ngay (không hoãn) khi không nên gọi AI.
export async function requestReport(
  userId: string,
  options: { dailyLimit: number },
): Promise<void> {
  const stats = await getTopicStats(userId, { days: REPORT_DAYS });
  if (stats.subjects.length === 0) throw new ReportRequestError("no_data");

  await prisma.$transaction(async (tx) => {
    // Hai lần bấm cùng lúc không được tạo hai job (và tốn hai lượt AI).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`report:${userId}`}))`;
    const active = await tx.job.count({
      where: { ...userJobs(userId), status: { in: [...activeStatuses] } },
    });
    if (active > 0) throw new ReportRequestError("busy");

    const latest = await tx.aiReport.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, recommendationsMd: true },
    });
    if (latest) {
      const newer = await tx.attempt.count({
        where: { userId, submittedAt: { gt: reportedThrough(latest) } },
      });
      if (newer === 0) throw new ReportRequestError("no_new_data");
    }

    // Job mới sẽ chiếm một lượt, nên đã dùng đủ hạn mức là phải từ chối.
    if ((await aiCallsToday()) >= options.dailyLimit) {
      throw new ReportRequestError("limit");
    }
    await enqueueJob(tx, REPORT_JOB_TYPE, { userId });
  });
}

export type ReportOptions = {
  apiKey: string | undefined;
  model: string;
  dailyLimit: number;
  requestCompletion?: (req: DeepSeekRequest) => Promise<JsonCompletion>;
};

const storedWeakTopicSchema = z.object({
  topicId: z.number().int(),
  subjectId: z.number().int(),
  path: z.array(z.string()),
  correct: z.number(),
  total: z.number(),
  ratio: z.number(),
  advice: z.string(),
});

export type StoredWeakTopic = z.infer<typeof storedWeakTopicSchema>;

const storedBodySchema = z.object({
  v: z.literal(1),
  summary: z.string(),
  plan: z.array(z.string()),
  // Giờ nộp của bài mới nhất đã nằm trong số liệu của báo cáo.
  through: z.iso.datetime().optional(),
});

// Bài nộp sau mốc này mới làm báo cáo khác đi. Báo cáo tạo trước khi có `through` thì dùng giờ tạo.
function reportedThrough(row: {
  createdAt: Date;
  recommendationsMd: string;
}): Date {
  let body: unknown;
  try {
    body = JSON.parse(row.recommendationsMd);
  } catch {
    return row.createdAt;
  }
  const through = storedBodySchema.safeParse(body).data?.through;
  return through ? new Date(through) : row.createdAt;
}

// Ngày theo giờ Việt Nam (UTC+7, không có giờ mùa hè), lưu vào cột date.
function vnDate(at: Date, daysAgo: number): Date {
  const vn = new Date(at.getTime() + 7 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate() - daysAgo),
  );
}

// Chạy trong worker: một lần gọi AI. Lỗi tạm thời (mạng, JSON hỏng) để job thử lại; hết lượt thì dừng hẳn.
export async function generateReport(
  userId: string,
  options: ReportOptions,
): Promise<void> {
  if (!options.apiKey) {
    throw new PermanentJobError("Chưa cấu hình DEEPSEEK_API_KEY trong .env.");
  }
  // Job hiện tại đã được tính trong số đếm, nên chỉ dừng khi vượt hẳn hạn mức.
  if ((await aiCallsToday()) > options.dailyLimit) {
    throw new PermanentJobError(LIMIT_MESSAGE);
  }

  // Mốc "đã có trong báo cáo" là giờ nộp của bài mới nhất, đọc trước số liệu: bài nộp xen giữa hai lần đọc vừa nằm
  // trong số liệu vừa sau mốc, chỉ tốn thêm một lượt chứ không chặn nhầm. Mốc so giờ nộp với giờ nộp (cùng do máy
  // chạy web ghi), nên đồng hồ worker lệch không làm bài nộp ngay trước lúc tạo bị coi là mới.
  // Chấp nhận một ca hiếm: giờ nộp gán ở đầu transaction nộp bài, nên hai lượt nộp chồng nhau đúng lúc đọc có thể
  // làm bài commit sau bị coi là đã có trong báo cáo, tới khi nộp bài kế tiếp.
  const now = new Date();
  const latestSubmission = await prisma.attempt.aggregate({
    where: { userId, submittedAt: { not: null } },
    _max: { submittedAt: true },
  });
  const through = latestSubmission._max.submittedAt;
  const stats = await getTopicStats(userId, { days: REPORT_DAYS });
  if (!through || stats.subjects.length === 0) {
    throw new PermanentJobError(REFUSAL_MESSAGES.no_data);
  }
  const leaves = listLeaves(stats.subjects);
  const input = buildReportInput(
    REPORT_DAYS,
    stats.subjects,
    leaves,
    stats.weakTopics,
  );
  const leafById = new Map(leaves.map((leaf) => [leaf.topicId, leaf]));

  const ask = options.requestCompletion ?? requestCompletion;
  const completion = await ask({
    apiKey: options.apiKey,
    model: options.model,
    system: buildReportSystemPrompt(),
    user: buildReportUserPrompt(input),
    thinking: false,
    timeoutMs: REPORT_TIMEOUT_MS,
    maxTokens: REPORT_MAX_TOKENS,
    // Như job giải đề: chỉ thử lại ở tầng job để hạn mức đếm đúng số lượt.
    maxAttempts: 1,
  });
  const parsed = parseReportResponse(completion.data, new Set(leafById.keys()));
  // Số liệu lấy từ thống kê, không lấy từ AI; lưu kèm để báo cáo cũ vẫn đúng khi danh mục đổi tên.
  const weakTopics: StoredWeakTopic[] = parsed.weakTopics.flatMap(
    ({ topicId, advice }) => {
      const leaf = leafById.get(topicId);
      if (!leaf) return [];
      const { subjectId, path, tally, ratio } = leaf;
      return [
        {
          topicId,
          subjectId,
          path,
          correct: tally.correct,
          total: tally.total,
          ratio,
          advice,
        },
      ];
    },
  );

  await prisma.aiReport.create({
    data: {
      userId,
      periodStart: vnDate(now, REPORT_DAYS - 1),
      periodEnd: vnDate(now, 0),
      weakTopics,
      recommendationsMd: JSON.stringify({
        v: 1,
        summary: parsed.summary,
        plan: parsed.plan,
        through: through.toISOString(),
      }),
      model: options.model,
      promptVersion: REPORT_PROMPT_VERSION,
    },
  });
}

export type ReportView = {
  createdAt: Date;
  periodStart: Date;
  periodEnd: Date;
  model: string;
  summary: string;
  plan: string[];
  weakTopics: StoredWeakTopic[];
};

export type ReportState = {
  report: ReportView | null;
  // Đang có job chờ hoặc đang chạy (kể cả đang chờ thử lại sau lỗi tạm thời).
  pending: boolean;
  // Lỗi của lần tạo gần nhất, chỉ khi lần đó thất bại hẳn.
  error: string | null;
};

function readReport(row: {
  createdAt: Date;
  periodStart: Date;
  periodEnd: Date;
  model: string;
  weakTopics: unknown;
  recommendationsMd: string;
}): ReportView | null {
  let body: unknown;
  try {
    body = JSON.parse(row.recommendationsMd);
  } catch {
    return null;
  }
  const parsedBody = storedBodySchema.safeParse(body);
  const topics = z.array(storedWeakTopicSchema).safeParse(row.weakTopics);
  if (!parsedBody.success || !topics.success) return null;
  return {
    createdAt: row.createdAt,
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    model: row.model,
    summary: parsedBody.data.summary,
    plan: parsedBody.data.plan,
    weakTopics: topics.data,
  };
}

export async function getReportState(userId: string): Promise<ReportState> {
  const [latest, job] = await Promise.all([
    prisma.aiReport.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: {
        createdAt: true,
        periodStart: true,
        periodEnd: true,
        model: true,
        weakTopics: true,
        recommendationsMd: true,
      },
    }),
    prisma.job.findFirst({
      where: userJobs(userId),
      orderBy: { id: "desc" },
      select: { status: true, lastError: true },
    }),
  ]);
  return {
    report: latest ? readReport(latest) : null,
    pending:
      job !== null &&
      (activeStatuses as readonly string[]).includes(job.status),
    error: job?.status === "failed" ? job.lastError : null,
  };
}
