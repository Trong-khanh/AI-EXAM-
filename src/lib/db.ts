import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";

// Giữ một client qua hot reload của dev, tránh mở quá nhiều kết nối.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: getEnv().DATABASE_URL,
    // adapter-pg gửi Date là giờ UTC không kèm múi và bỏ phần múi khi đọc timestamptz, nên phiên phải ở UTC; DB ở múi
    // khác sẽ lưu và đọc lệch nhiều giờ. Tham số `options` trong DATABASE_URL sẽ ghi đè giá trị này.
    options: "-c timezone=UTC",
  });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
