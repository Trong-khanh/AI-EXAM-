import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  assertStorageKey,
  type ObjectReader,
  type ObjectStorage,
} from "./object-storage";

export function createLocalStorage(
  rootDir: string,
): ObjectStorage & ObjectReader {
  const root = path.resolve(rootDir);
  const resolveKey = (key: string) => {
    assertStorageKey(key);
    return path.join(root, key);
  };
  return {
    async get(key) {
      return readFile(resolveKey(key));
    },
    async put(key, data) {
      const target = resolveKey(key);
      await mkdir(path.dirname(target), { recursive: true });
      // Ghi vào file tạm rồi rename: nếu tiến trình bị dừng giữa chừng, không để lại
      // file cụt dưới đúng khóa sha256 (lần upload sau sẽ coi là đã có).
      const tmp = `${target}.${randomUUID()}.tmp`;
      await writeFile(tmp, data);
      await rename(tmp, target);
    },
  };
}
