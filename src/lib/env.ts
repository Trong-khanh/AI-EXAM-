import { z } from "zod";

const R2_KEYS = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
] as const;

const envSchema = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgresql$/ }),
    // Ký cookie phiên; tối thiểu 32 ký tự để không đoán được bằng brute force.
    SESSION_SECRET: z.string().min(32),
    STORAGE_DIR: z.string().min(1).default("storage"),
    // Chỉ worker cần khóa này; app web vẫn chạy khi chưa đặt.
    DEEPSEEK_API_KEY: z.string().min(1).optional(),
    DEEPSEEK_MODEL: z.string().min(1).default("deepseek-flash"),
    // Chặn chi phí DeepSeek: số lần gọi AI tối đa mỗi ngày (giờ Việt Nam).
    AI_DAILY_LIMIT: z.coerce.number().int().min(0).default(50),
    // Cloudflare R2 cho file đề khi deploy. Account ID và tên bucket nằm trong URL nên kiểm tra định dạng.
    R2_ACCOUNT_ID: z
      .string()
      .regex(/^[0-9a-f]{32}$/)
      .optional(),
    R2_ACCESS_KEY_ID: z.string().min(1).optional(),
    R2_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    R2_BUCKET: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)
      .optional(),
  })
  .superRefine((env, ctx) => {
    // Thiếu một biến mà vẫn chạy thì file sẽ âm thầm rơi về ổ đĩa tạm của server và mất khi restart.
    const missing = R2_KEYS.filter((key) => env[key] === undefined);
    if (missing.length === 0 || missing.length === R2_KEYS.length) return;
    for (const key of missing) {
      ctx.addIssue({ code: "custom", path: [key], message: "Thiếu biến R2" });
    }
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
