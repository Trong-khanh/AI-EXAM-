import { describe, expect, it } from "vitest";
import {
  SESSION_TTL_SECONDS,
  createSessionToken,
  readSessionToken,
} from "@/server/auth/session";

const SECRET = "s".repeat(32);
const USER_ID = "3f8b2c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const NOW = 1_700_000_000_000;

describe("session token", () => {
  it("đọc lại đúng userId khi còn hạn", () => {
    const token = createSessionToken(USER_ID, SECRET, NOW);
    expect(readSessionToken(token, SECRET, NOW + 1000)).toBe(USER_ID);
  });

  it("từ chối khi hết hạn", () => {
    const token = createSessionToken(USER_ID, SECRET, NOW);
    expect(
      readSessionToken(token, SECRET, NOW + (SESSION_TTL_SECONDS + 1) * 1000),
    ).toBeNull();
  });

  it("từ chối khi dùng sai secret", () => {
    const token = createSessionToken(USER_ID, SECRET, NOW);
    expect(readSessionToken(token, "t".repeat(32), NOW)).toBeNull();
  });

  it("từ chối khi payload bị sửa", () => {
    const token = createSessionToken(USER_ID, SECRET, NOW);
    const [, sig] = token.split(".");
    const forged = Buffer.from(
      JSON.stringify({
        sub: "11111111-2222-4333-8444-555555555555",
        exp: 9999999999,
      }),
    ).toString("base64url");
    expect(readSessionToken(`${forged}.${sig}`, SECRET, NOW)).toBeNull();
  });

  it("từ chối chuỗi rỗng hoặc sai cấu trúc", () => {
    expect(readSessionToken("", SECRET, NOW)).toBeNull();
    expect(readSessionToken("abc", SECRET, NOW)).toBeNull();
    expect(readSessionToken("abc.", SECRET, NOW)).toBeNull();
  });
});
