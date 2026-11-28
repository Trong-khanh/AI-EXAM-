import { cookies } from "next/headers";
import { getEnv } from "@/lib/env";
import { SESSION_COOKIE, readSessionToken } from "./session";

// Kiểm tra phiên ở từng route/page thay vì middleware, để mỗi điểm vào đều tự bảo vệ.
export async function getSessionUserId(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return readSessionToken(token, getEnv().SESSION_SECRET);
}
