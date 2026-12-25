import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  const { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = process.env;
  if (!SEED_ADMIN_EMAIL || !SEED_ADMIN_PASSWORD || SEED_ADMIN_PASSWORD.length < 12) {
    throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (min 12 chars)");
  }
  const email = SEED_ADMIN_EMAIL.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) return console.log("Admin already exists");

  await prisma.user.create({
    data: {
      name: "Super Admin",
      email,
      passwordHash: await argon2.hash(SEED_ADMIN_PASSWORD),
      isSuperAdmin: true,
    },
  });
  console.log("Super Admin created");
}

main().finally(() => prisma.$disconnect());