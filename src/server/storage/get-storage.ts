import { getEnv } from "@/lib/env";
import { createLocalStorage } from "./local-storage";
import type { ObjectReader, ObjectStorage } from "./object-storage";
import { createR2Storage } from "./r2-storage";

// env.ts bảo đảm 4 biến R2 có đủ hoặc trống cả; trống thì lưu vào ổ đĩa như khi chạy local.
export function getStorage(): ObjectStorage & ObjectReader {
  const env = getEnv();
  if (
    env.R2_ACCOUNT_ID &&
    env.R2_ACCESS_KEY_ID &&
    env.R2_SECRET_ACCESS_KEY &&
    env.R2_BUCKET
  ) {
    return createR2Storage({
      accountId: env.R2_ACCOUNT_ID,
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      bucket: env.R2_BUCKET,
    });
  }
  return createLocalStorage(env.STORAGE_DIR);
}
