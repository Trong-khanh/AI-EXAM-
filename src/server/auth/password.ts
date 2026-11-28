import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Tham số scrypt mặc định của Node (N=2^14, r=8, p=1) đủ chậm cho brute force mà vẫn chạy được trên Vercel.
const KEY_LENGTH = 64;
const N = 16384;
const R = 8;
const P = 1;
const PREFIX = "scrypt";

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, { N, r: R, p: P }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return [PREFIX, N, R, P, salt.toString("hex"), key.toString("hex")].join("$");
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== PREFIX) return false;
  const [, n, r, p, saltHex, keyHex] = parts;
  if (Number(n) !== N || Number(r) !== R || Number(p) !== P) return false;

  const expected = Buffer.from(keyHex, "hex");
  const actual = await deriveKey(password, Buffer.from(saltHex, "hex"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
