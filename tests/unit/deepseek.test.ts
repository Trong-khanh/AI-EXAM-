import { describe, expect, it, vi } from "vitest";
import {
  parseJsonContent,
  requestCompletion,
  requestJson,
} from "@/server/ai/deepseek";
import { PermanentJobError } from "@/server/jobs/errors";

const KEY = "sk-test-key-khong-that";

function completion(content: string | null) {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function request(fetchImpl: typeof fetch) {
  return requestJson({
    apiKey: KEY,
    model: "deepseek-flash",
    system: "Trả về JSON.",
    user: "nội dung",
    fetchImpl,
    retryDelayMs: 0,
  });
}

describe("requestJson (DeepSeek)", () => {
  it("gửi đúng endpoint, model, JSON mode và tắt thinking", async () => {
    const fetchImpl = vi.fn(async () => completion('{"questions":[]}'));
    const result = await request(fetchImpl);

    expect(result).toEqual({ questions: [] });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.deepseek.com/chat/completions");
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("deepseek-flash");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.thinking).toEqual({ type: "disabled" });
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${KEY}` });
  });

  it("thử lại khi gặp 429 rồi thành công", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response("busy", { status: 429 }))
      .mockResolvedValueOnce(completion('{"questions":[]}'));
    await expect(request(fetchImpl)).resolves.toEqual({ questions: [] });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("thử lại khi nội dung trả về không phải JSON", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(completion("không phải json"))
      .mockResolvedValueOnce(completion('{"questions":[]}'));
    await expect(request(fetchImpl)).resolves.toEqual({ questions: [] });
  });

  it("dừng hẳn khi API key bị từ chối (401), không thử lại", async () => {
    const fetchImpl = vi.fn(async () => new Response("", { status: 401 }));
    await expect(request(fetchImpl)).rejects.toBeInstanceOf(PermanentJobError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("sau 3 lần vẫn lỗi thì báo lỗi và không lộ API key", async () => {
    const fetchImpl = vi.fn(async () => new Response("", { status: 500 }));
    const err = await request(fetchImpl).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(String(err)).not.toContain(KEY);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("content rỗng được coi là lỗi tạm thời", async () => {
    const fetchImpl = vi.fn(async () => completion(null));
    await expect(request(fetchImpl)).rejects.toThrow("vẫn lỗi");
  });
  it("bật thinking khi giải đề: gửi thinking enabled, bỏ temperature, dùng max_tokens được truyền", async () => {
    const fetchImpl = vi.fn(async () => completion('{"items":[]}'));
    await requestCompletion({
      apiKey: KEY,
      model: "deepseek-flash",
      system: "s",
      user: "u",
      fetchImpl,
      thinking: true,
      maxTokens: 4000,
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const body = JSON.parse(init.body as string);
    expect(body.thinking).toEqual({ type: "enabled" });
    expect(body).not.toHaveProperty("temperature");
    expect(body.max_tokens).toBe(4000);
  });

  it("trả kèm số token đã dùng; response không có usage thì là null", async () => {
    const withUsage = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "{}" } }],
            usage: { prompt_tokens: 120, completion_tokens: 45 },
          }),
          { status: 200 },
        ),
    );
    await expect(
      requestCompletion({
        apiKey: KEY,
        model: "m",
        system: "s",
        user: "u",
        fetchImpl: withUsage,
      }),
    ).resolves.toEqual({
      data: {},
      usage: { inputTokens: 120, outputTokens: 45 },
    });

    const without = vi.fn(async () => completion("{}"));
    await expect(
      requestCompletion({
        apiKey: KEY,
        model: "m",
        system: "s",
        user: "u",
        fetchImpl: without,
      }),
    ).resolves.toEqual({ data: {}, usage: null });
  });

  it("tôn trọng maxAttempts được truyền", async () => {
    const fetchImpl = vi.fn(async () => new Response("", { status: 503 }));
    await expect(
      requestCompletion({
        apiKey: KEY,
        model: "m",
        system: "s",
        user: "u",
        fetchImpl,
        retryDelayMs: 0,
        maxAttempts: 2,
      }),
    ).rejects.toThrow("sau 2 lần thử");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("câu trả lời bị cắt vì hết max_tokens thì dừng hẳn, không thử lại", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [
              { message: { content: '{"items":[' }, finish_reason: "length" },
            ],
          }),
          { status: 200 },
        ),
    );
    await expect(request(fetchImpl)).rejects.toBeInstanceOf(PermanentJobError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("parseJsonContent", () => {
  it("đọc được JSON bị bọc trong khối ```json hoặc có chữ thừa", () => {
    expect(parseJsonContent('{"items":[]}')).toEqual({ items: [] });
    expect(parseJsonContent('```json\n{"items":[1]}\n```')).toEqual({
      items: [1],
    });
    expect(parseJsonContent('Đây là kết quả: {"a":1} xong.')).toEqual({ a: 1 });
  });

  it("JSON hỏng thật thì trả undefined", () => {
    expect(parseJsonContent('{"items":[')).toBeUndefined();
    expect(parseJsonContent("không có json")).toBeUndefined();
  });
});
