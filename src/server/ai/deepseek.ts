import { z } from "zod";
import { PermanentJobError } from "@/server/jobs/errors";

// Endpoint OpenAI-compatible của DeepSeek (tài liệu: api-docs.deepseek.com).
const ENDPOINT = "https://api.deepseek.com/chat/completions";
const TIMEOUT_MS = 90_000;
const MAX_ATTEMPTS = 3;

const completionSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullable() }) }))
    .min(1),
});

export type DeepSeekRequest = {
  apiKey: string;
  model: string;
  system: string;
  user: string;
  fetchImpl?: typeof fetch;
  retryDelayMs?: number;
};

class TransientError extends Error {}

// Gọi chat completion và trả về JSON đã parse (chưa validate schema nghiệp vụ).
// Lỗi mạng, 429, 5xx và JSON hỏng được thử lại; lỗi cấu hình (401, 400) thì dừng ngay.
export async function requestJson(req: DeepSeekRequest): Promise<unknown> {
  const fetchImpl = req.fetchImpl ?? fetch;
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await requestOnce(req, fetchImpl);
    } catch (err) {
      if (!(err instanceof TransientError)) throw err;
      lastError = err;
      if (attempt < MAX_ATTEMPTS) {
        await sleep((req.retryDelayMs ?? 2000) * attempt);
      }
    }
  }
  throw new Error(
    `DeepSeek vẫn lỗi sau ${MAX_ATTEMPTS} lần thử: ${String(lastError)}`,
  );
}

async function requestOnce(
  req: DeepSeekRequest,
  fetchImpl: typeof fetch,
): Promise<unknown> {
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
        // Tắt thinking: tác vụ tách câu chỉ cần trích xuất, chậm và đắt hơn không đem lại lợi ích.
        thinking: { type: "disabled" },
        temperature: 0,
        max_tokens: 8192,
        stream: false,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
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
  const content = body.data.choices[0].message.content;
  if (!content || content.trim() === "") {
    throw new TransientError("response rỗng");
  }
  try {
    return JSON.parse(content);
  } catch {
    throw new TransientError("nội dung không phải JSON");
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
