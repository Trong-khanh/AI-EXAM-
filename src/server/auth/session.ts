import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const SESSION_COOKIE = "thpt_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

const payloadSchema = z.object({
  sub: z.uuid(),
  exp: z.number().int(),
});

// Token dạng `base64url(payload).base64url(hmac)`. Không lưu trạng thái phía server,
// nên đăng xuất chỉ xóa cookie; token cũ vẫn hợp lệ tới khi hết hạn (7 ngày).
function sign(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

export function createSessionToken(
  userId: string,
  secret: string,
  now: number = Date.now(),
): string {
  const payload = {
    sub: userId,
    exp: Math.floor(now / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded, secret)}`;
}

export function readSessionToken(
  token: string,
  secret: string,
  now: number = Date.now(),
): string | null {
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) return null;

  const encoded = token.slice(0, dot);
  const signature = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(encoded, secret));
  if (
    signature.length !== expected.length ||
    !timingSafeEqual(signature, expected)
  )
    return null;

  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const parsed = payloadSchema.safeParse(raw);
  if (!parsed.success) return null;
  if (parsed.data.exp <= Math.floor(now / 1000)) return null;
  return parsed.data.sub;
}
