import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

const base = {
  DATABASE_URL: "postgresql://user@localhost:5432/db",
  SESSION_SECRET: "x".repeat(32),
};

describe("parseEnv", () => {
  it("nhận cấu hình hợp lệ và đặt STORAGE_DIR mặc định", () => {
    const env = parseEnv(base);
    expect(env.DATABASE_URL).toBe(base.DATABASE_URL);
    expect(env.STORAGE_DIR).toBe("storage");
  });

  it("từ chối khi thiếu DATABASE_URL và nêu tên biến", () => {
    expect(() => parseEnv({ SESSION_SECRET: base.SESSION_SECRET })).toThrow(
      "DATABASE_URL",
    );
  });

  it("từ chối giao thức không phải postgresql", () => {
    expect(() =>
      parseEnv({ ...base, DATABASE_URL: "mysql://localhost/db" }),
    ).toThrow("DATABASE_URL");
  });

  it("từ chối SESSION_SECRET ngắn hơn 32 ký tự", () => {
    expect(() => parseEnv({ ...base, SESSION_SECRET: "short" })).toThrow(
      "SESSION_SECRET",
    );
  });
});

describe("parseEnv: biến R2", () => {
  const r2 = {
    R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
    R2_ACCESS_KEY_ID: "key-id",
    R2_SECRET_ACCESS_KEY: "secret",
    R2_BUCKET: "thpt-files",
  };

  it("nhận khi có đủ 4 biến hoặc không có biến nào", () => {
    expect(parseEnv({ ...base, ...r2 }).R2_BUCKET).toBe("thpt-files");
    expect(parseEnv(base).R2_BUCKET).toBeUndefined();
  });

  it("thiếu một biến thì từ chối và nêu tên biến thiếu", () => {
    const partial: Record<string, string> = { ...base, ...r2 };
    delete partial.R2_SECRET_ACCESS_KEY;
    expect(() => parseEnv(partial)).toThrow("R2_SECRET_ACCESS_KEY");
  });

  it("từ chối account ID và tên bucket sai định dạng", () => {
    expect(() =>
      parseEnv({ ...base, ...r2, R2_ACCOUNT_ID: "evil.example.com/x" }),
    ).toThrow("R2_ACCOUNT_ID");
    expect(() =>
      parseEnv({ ...base, ...r2, R2_BUCKET: "Bucket/../x" }),
    ).toThrow("R2_BUCKET");
  });
});
