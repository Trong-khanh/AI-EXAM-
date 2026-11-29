import os from "node:os";
import path from "node:path";
import { config as loadDotenv } from "dotenv";
import { defineConfig } from "vitest/config";

// Integration test chỉ được chạy trên DB riêng `thpt_review_test`: lấy host/user từ .env
// nhưng luôn thay tên DB, để không bao giờ ghi vào `thpt_review_dev`.
const { parsed } = loadDotenv({ path: ".env", quiet: true });
const testUrl = new URL(process.env.DATABASE_URL ?? parsed?.DATABASE_URL ?? "");
testUrl.pathname = "/thpt_review_test";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    env: {
      DATABASE_URL: testUrl.toString(),
      SESSION_SECRET: "s".repeat(32),
      // Test dùng storage giả; thư mục tạm để không đụng vào storage của dev.
      STORAGE_DIR: path.join(os.tmpdir(), "thpt-review-test-storage"),
    },
  },
});
