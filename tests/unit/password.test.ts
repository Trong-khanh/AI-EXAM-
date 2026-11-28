import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/server/auth/password";

describe("hashPassword / verifyPassword", () => {
  it("xác minh đúng mật khẩu và từ chối sai mật khẩu", async () => {
    const hash = await hashPassword("correct horse battery");
    await expect(verifyPassword("correct horse battery", hash)).resolves.toBe(
      true,
    );
    await expect(verifyPassword("wrong password here", hash)).resolves.toBe(
      false,
    );
  });

  it("cùng mật khẩu nhưng hai lần hash ra chuỗi khác nhau (có salt)", async () => {
    const a = await hashPassword("same-password-1");
    const b = await hashPassword("same-password-1");
    expect(a).not.toBe(b);
  });

  it("từ chối chuỗi hash không đúng định dạng", async () => {
    await expect(verifyPassword("anything", "plain-text")).resolves.toBe(false);
    await expect(
      verifyPassword("anything", "scrypt$1$1$1$00$00"),
    ).resolves.toBe(false);
  });
});
