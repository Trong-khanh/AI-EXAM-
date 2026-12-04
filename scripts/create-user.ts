// Tạo hoặc đổi mật khẩu tài khoản duy nhất. Đọc từ biến môi trường để mật khẩu
// không nằm trong lịch sử shell:
//   APP_USER_EMAIL=... APP_USER_PASSWORD=... npm run user:create
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/server/auth/password";

async function main() {
  const email = process.env.APP_USER_EMAIL;
  const password = process.env.APP_USER_PASSWORD;
  const connectionString = process.env.DATABASE_URL;
  if (!email || !password || !connectionString) {
    throw new Error("Cần APP_USER_EMAIL, APP_USER_PASSWORD và DATABASE_URL");
  }
  if (password.length < 12) {
    throw new Error("Mật khẩu phải có ít nhất 12 ký tự");
  }

  const prisma = new PrismaClient({
    // Phiên phải ở UTC, lý do ở src/lib/db.ts.
    adapter: new PrismaPg({ connectionString, options: "-c timezone=UTC" }),
  });
  try {
    const passwordHash = await hashPassword(password);
    await prisma.user.upsert({
      where: { email },
      update: { passwordHash },
      create: { email, passwordHash },
    });
    console.log(`Đã lưu tài khoản ${email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
