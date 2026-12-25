import argon2 from "argon2";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/error.js";

const profileSelect = { id: true, name: true, email: true, createdAt: true };

async function verifyPassword(userId: string, password: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await argon2.verify(user.passwordHash, password))) {
    throw new AppError(400, "Current password is incorrect");
  }
  return user;
}

const revokeSessions = (userId: string) =>
  prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });

export async function getProfileService(userId: string) {
  return prisma.user.findUniqueOrThrow({ where: { id: userId }, select: profileSelect });
}

export async function updateProfileService(
  userId: string,
  organizationId: string,
  data: { name?: string; email?: string; currentPassword?: string },
) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const emailChanged = data.email !== undefined && data.email !== user.email;

  if (emailChanged) {
    if (!data.currentPassword) throw new AppError(400, "Current password is required to change email");
    await verifyPassword(userId, data.currentPassword);
  }

  const [profile] = await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { name: data.name, email: data.email },
      select: profileSelect,
    }),
    prisma.organization.update({ where: { id: organizationId }, data: { name: data.name } }),
  ]);
  if (emailChanged) await revokeSessions(userId);

  return profile;
}

export async function changePasswordService(userId: string, currentPassword: string, newPassword: string) {
  await verifyPassword(userId, currentPassword);
  const passwordHash = await argon2.hash(newPassword);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    revokeSessions(userId),
  ]);
}