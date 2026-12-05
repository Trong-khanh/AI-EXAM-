import { AwsClient } from "aws4fetch";
import {
  assertStorageKey,
  StorageError,
  type ObjectReader,
  type ObjectStorage,
} from "./object-storage";

export type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
};

const TIMEOUT_MS = 30_000;
// aws4fetch tự thử lại khi R2 trả 5xx hoặc 429; mặc định của thư viện là 10 lần, quá nhiều cho một lượt upload.
const RETRIES = 2;

export function createR2Storage(
  config: R2Config,
  timeoutMs = TIMEOUT_MS,
): ObjectStorage & ObjectReader {
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
    retries: RETRIES,
  });
  const baseUrl = `https://${config.accountId}.r2.cloudflarestorage.com/${config.bucket}/`;

  async function send(
    method: "GET" | "PUT",
    key: string,
    body?: Uint8Array<ArrayBuffer>,
  ): Promise<Response> {
    assertStorageKey(key);
    // Một mốc timeout cho cả các lần thử lại.
    const res = await client.fetch(baseUrl + key, {
      method,
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      await res.body?.cancel();
      // 4xx (trừ 408, 429) là khoá sai quyền, file không còn hoặc request sai: thử lại vẫn lỗi.
      const permanent =
        res.status < 500 && res.status !== 408 && res.status !== 429;
      throw new StorageError(
        `R2 ${method} ${key} lỗi HTTP ${res.status}`,
        permanent,
      );
    }
    return res;
  }

  return {
    async get(key) {
      const res = await send("GET", key);
      return Buffer.from(await res.arrayBuffer());
    },
    async put(key, data) {
      // Buffer có thể nằm trên SharedArrayBuffer nên không khớp kiểu body của fetch; chép ra (file tối đa 4 MB).
      const res = await send("PUT", key, new Uint8Array(data));
      await res.body?.cancel();
    },
  };
}
