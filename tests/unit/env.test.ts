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
