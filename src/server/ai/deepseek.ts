import { z } from "zod";
import { PermanentJobError } from "@/server/jobs/errors";

// Endpoint OpenAI-compatible của DeepSeek (tài liệu: api-docs.deepseek.com).
const ENDPOINT = "https://api.deepseek.com/chat/completions";
const TIMEOUT_MS = 90_000;
const MAX_ATTEMPTS = 3;

const completionSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullable() }),
        finish_reason: z.string().nullable().optional(),
      }),
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().int().nonnegative(),
      completion_tokens: z.number().int().nonnegative(),
    })
    .optional(),
});

export type DeepSeekRequest = {
  apiKey: string;
  model: string;
  system: string;
  user: string;
  fetchImpl?: typeof fetch;
  retryDelayMs?: number;
  // Bật suy luận cho việc cần giải bài; tách câu chỉ là trích xuất nên để tắt cho nhanh và rẻ.
  thinking?: boolean;
  timeoutMs?: number;
  maxAttempts?: number;
  maxTokens?: number;
};

export type TokenUsage = { inputTokens: number; outputTokens: number };
export type JsonCompletion = { data: unknown; usage: TokenUsage | null };

class TransientError extends Error {}

// Gọi chat completion và trả về JSON đã parse (chưa validate schema nghiệp vụ).
// Lỗi mạng, 429, 5xx và JSON hỏng được thử lại; lỗi cấu hình (401, 400) thì dừng ngay.
export async function requestJson(req: DeepSeekRequest): Promise<unknown> {
  return (await requestCompletion(req)).data;
}

// Như requestJson nhưng trả kèm số token đã dùng, để lưu chi phí theo từng lời giải.
export async function requestCompletion(
  req: DeepSeekRequest,
): Promise<JsonCompletion> {
  const fetchImpl = req.fetchImpl ?? fetch;
  const maxAttempts = req.maxAttempts ?? MAX_ATTEMPTS;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await requestOnce(req, fetchImpl);
    } catch (err) {
      if (!(err instanceof TransientError)) throw err;
      lastError = err;
      if (attempt < maxAttempts) {
        await sleep((req.retryDelayMs ?? 2000) * attempt);
      }
    }
  }
  throw new Error(
    `DeepSeek vẫn lỗi sau ${maxAttempts} lần thử: ${String(lastError)}`,
  );
}

async function requestOnce(
  req: DeepSeekRequest,
  fetchImpl: typeof fetch,
): Promise<JsonCompletion> {
  let response: Response;
  try {
    response = await fetchImpl(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${req.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: req.model,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
        response_format: { type: "json_object" },
        thinking: { type: req.thinking ? "enabled" : "disabled" },
        // Chế độ suy luận tự chọn cách lấy mẫu, nên chỉ đặt temperature khi tắt thinking.
        ...(req.thinking ? {} : { temperature: 0 }),
        max_tokens: req.maxTokens ?? 8192,
        stream: false,
      }),
      signal: AbortSignal.timeout(req.timeoutMs ?? TIMEOUT_MS),
    });
  } catch (err) {
    throw new TransientError(`lỗi mạng: ${(err as Error).name}`);
  }

  if (response.status === 401 || response.status === 403) {
    throw new PermanentJobError(
      "DeepSeek từ chối API key (kiểm tra DEEPSEEK_API_KEY).",
    );
  }
  if (response.status === 429 || response.status >= 500) {
    throw new TransientError(`HTTP ${response.status}`);
  }
  if (!response.ok) {
    throw new PermanentJobError(`DeepSeek trả lỗi HTTP ${response.status}.`);
  }

  const json: unknown = await response.json().catch(() => null);
  const body = completionSchema.safeParse(json);
  if (!body.success) {
    throw new TransientError("response không đúng cấu trúc");
  }
  // Bị cắt vì hết max_tokens thì gọi lại y hệt cũng bị cắt: dừng ngay thay vì tốn thêm tiền.
  if (body.data.choices[0].finish_reason === "length") {
    throw new PermanentJobError(
      "Câu trả lời của AI bị cắt vì vượt giới hạn token; cần giảm số câu mỗi lần gọi.",
    );
  }
  const content = body.data.choices[0].message.content;
  if (!content || content.trim() === "") {
    throw new TransientError("response rỗng");
  }
  const usage = body.data.usage
    ? {
        inputTokens: body.data.usage.prompt_tokens,
        outputTokens: body.data.usage.completion_tokens,
      }
    : null;
  const data = parseJsonContent(content);
  if (data === undefined) {
    // Kèm vị trí lỗi và đoạn quanh đó để chẩn đoán; nội dung là đề thi và lời giải, không chứa secret.
    throw new TransientError(
      `nội dung không phải JSON (${content.length} ký tự): ${describeJsonError(content)}`,
    );
  }
  return { data, usage };
}

function describeJsonError(content: string): string {
  try {
    JSON.parse(content);
    return "";
  } catch (err) {
    const message = (err as Error).message;
    const at = Number(/position (\d+)/.exec(message)?.[1] ?? NaN);
    const near = Number.isNaN(at)
      ? content.slice(-80)
      : content.slice(Math.max(0, at - 60), at + 20);
    return `${message} | gần: ${JSON.stringify(near)}`;
  }
}

// JSON mode thỉnh thoảng vẫn trả kèm khối ```json hoặc chữ thừa quanh object: thử lấy phần từ { đầu tới } cuối.
export function parseJsonContent(content: string): unknown {
  for (const candidate of [
    content,
    content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1),
  ]) {
    if (candidate.trim() === "") continue;
    try {
      return JSON.parse(candidate);
    } catch {
      // Thử ứng viên tiếp theo; hết ứng viên thì trả undefined để báo lỗi tạm thời.
    }
  }
  return undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
