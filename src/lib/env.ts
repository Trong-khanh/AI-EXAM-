import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgresql$/ }),
  // Ký cookie phiên; tối thiểu 32 ký tự để không đoán được bằng brute force.
  SESSION_SECRET: z.string().min(32),
  STORAGE_DIR: z.string().min(1).default("storage"),
  // Chỉ worker cần khóa này; app web vẫn chạy khi chưa đặt.
  DEEPSEEK_API_KEY: z.string().min(1).optional(),
  DEEPSEEK_MODEL: z.string().min(1).default("deepseek-flash"),
  // Chặn chi phí DeepSeek: số lần gọi AI tối đa mỗi ngày (giờ Việt Nam).
  AI_DAILY_LIMIT: z.coerce.number().int().min(0).default(50),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const names = result.error.issues
      .map((issue) => issue.path.join("."))
      .join(", ");
    throw new Error(`Biến môi trường không hợp lệ: ${names}`);
  }
  return result.data;
}

// Đọc lazy để build Next.js không cần biến môi trường khi chưa dùng tới.
let cached: Env | undefined;
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
