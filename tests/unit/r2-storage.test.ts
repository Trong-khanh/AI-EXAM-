import { afterEach, describe, expect, it, vi } from "vitest";
import { StorageError } from "@/server/storage/object-storage";
import { createR2Storage } from "@/server/storage/r2-storage";

const config = {
  accountId: "a".repeat(32),
  accessKeyId: "AKIDTEST",
  secretAccessKey: "bi-mat-khong-duoc-lo",
  bucket: "thpt-files",
};
const KEY = `00000000-0000-0000-0000-000000000000/${"b".repeat(64)}.pdf`;
const OBJECT_URL = `https://${"a".repeat(32)}.r2.cloudflarestorage.com/thpt-files/${KEY}`;

function stubFetch(handler: (req: Request) => Promise<Response> | Response) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createR2Storage", () => {
  it("put gửi PUT đã ký SigV4 tới đúng bucket và khóa, kèm nguyên nội dung", async () => {
    const fetchMock = stubFetch(() => new Response(null, { status: 200 }));
    await createR2Storage(config).put(KEY, Buffer.from("noi-dung-de"));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const req = fetchMock.mock.calls[0][0];
    expect(req.method).toBe("PUT");
    expect(req.url).toBe(OBJECT_URL);
    expect(req.headers.get("authorization")).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIDTEST\/\d{8}\/auto\/s3\/aws4_request, /,
    );
    expect(Buffer.from(await req.arrayBuffer()).toString()).toBe("noi-dung-de");
  });

  it("get trả về đúng các byte R2 gửi về", async () => {
    stubFetch(() => new Response(Buffer.from([1, 2, 3]), { status: 200 }));
    const data = await createR2Storage(config).get(KEY);
    expect([...data]).toEqual([1, 2, 3]);
  });

  it("lỗi 4xx thì báo mã lỗi, coi là lỗi vĩnh viễn, không lộ secret", async () => {
    stubFetch(() => new Response("<Error/>", { status: 403 }));
    const promise = createR2Storage(config).get(KEY);
    await expect(promise).rejects.toThrow("HTTP 403");
    await expect(promise).rejects.toMatchObject({ permanent: true });
    await expect(promise).rejects.not.toThrow(config.secretAccessKey);
  });

  it("thử lại khi R2 trả 5xx, nhưng tối đa 3 lần gửi; vẫn lỗi thì là lỗi tạm", async () => {
    const flaky = stubFetch(() => new Response(null, { status: 503 }));
    const promise = createR2Storage(config).put(KEY, Buffer.from("x"));
    await expect(promise).rejects.toBeInstanceOf(StorageError);
    await expect(promise).rejects.toMatchObject({ permanent: false });
    await expect(promise).rejects.toThrow("HTTP 503");
    expect(flaky).toHaveBeenCalledTimes(3);

    let calls = 0;
    stubFetch(() => new Response(null, { status: ++calls < 3 ? 503 : 200 }));
    await createR2Storage(config).put(KEY, Buffer.from("x"));
    expect(calls).toBe(3);
  });

  it("từ chối khóa lạ trước khi gọi mạng", async () => {
    const fetchMock = stubFetch(() => new Response(null, { status: 200 }));
    await expect(
      createR2Storage(config).put("../khac/de.pdf", Buffer.from("x")),
    ).rejects.toThrow("không hợp lệ");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("R2 không trả lời thì hết giờ và báo lỗi", async () => {
    stubFetch(
      (req) =>
        new Promise<Response>((_, reject) => {
          req.signal.addEventListener("abort", () => reject(req.signal.reason));
        }),
    );
    await expect(createR2Storage(config, 20).get(KEY)).rejects.toThrow();
  });
});
