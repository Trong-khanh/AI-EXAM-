import { prisma } from "@/lib/db";
import { verifyPassword } from "./password";

// Hash giả để lần đăng nhập với email không tồn tại vẫn tốn thời gian như thật,
// tránh lộ email nào có tài khoản qua độ trễ phản hồi.
const DUMMY_HASH =
  "scrypt$16384$8$1$00000000000000000000000000000000$" + "00".repeat(64);

export async function authenticate(
  email: string,
  password: string,
): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !user.passwordHash || !ok) return null;
  return user.id;
}
