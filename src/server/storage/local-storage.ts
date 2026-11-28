import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export interface ObjectStorage {
  put(key: string, data: Buffer): Promise<void>;
}

// Khóa do server tạo (`userId/sha256.ext`), không nhận từ client. Kiểm tra lại để
// chặn path traversal nếu có ai gọi hàm này với khóa lạ.
const KEY_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f]{64}\.(pdf|docx|jpg|png)$/;

export function createLocalStorage(rootDir: string): ObjectStorage {
  const root = path.resolve(rootDir);
  return {
    async put(key, data) {
      if (!KEY_PATTERN.test(key)) {
        throw new Error(`Khóa lưu trữ không hợp lệ: ${key}`);
      }
      const target = path.join(root, key);
      await mkdir(path.dirname(target), { recursive: true });
      // Ghi vào file tạm rồi rename: nếu tiến trình bị dừng giữa chừng, không để lại
      // file cụt dưới đúng khóa sha256 (lần upload sau sẽ coi là đã có).
      const tmp = `${target}.${randomUUID()}.tmp`;
      await writeFile(tmp, data);
      await rename(tmp, target);
    },
  };
}
