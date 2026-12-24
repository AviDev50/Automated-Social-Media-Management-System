import { createHash, randomBytes, randomUUID } from "crypto";
import argon2 from "argon2";
import jwt from "jsonwebtoken";
import prisma from "../../config/db.js";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/error.js";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

// unknown email par bhi verify chale, taaki timing se account pata na chale
const dummyHash = argon2.hash(randomBytes(32).toString("hex"));

async function issueTokens(userId: string, organizationId: string, familyId: string) {
  const refreshToken = randomBytes(48).toString("base64url");

  await prisma.refreshToken.create({
    data: {
      userId,
      organizationId,
      familyId,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    },
  });

  const accessToken = jwt.sign({ org: organizationId }, env.JWT_ACCESS_SECRET, {
    subject: userId,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    algorithm: "HS256",
  });

  return { accessToken, refreshToken };
}

async function revokeFamily(familyId: string) {
  await prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function loginService(email: string, password: string, organizationId?: string) {
  const user = await prisma.user.findUnique({ where: { email }, include: { memberships: true } });
  const valid = await argon2.verify(user?.passwordHash ?? (await dummyHash), password);
  const member = user?.memberships.find((m) => !organizationId || m.organizationId === organizationId);

  if (!user?.isActive || !valid || !member) {
    throw new AppError(401, "Invalid email or password");
  }
  return issueTokens(user.id, member.organizationId, randomUUID());
}

export async function refreshTokenService(token: string) {
  const invalid = new AppError(401, "Please log in again");

  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { memberships: true } } },
  });
  if (!row || row.expiresAt < new Date()) throw invalid;

  // atomic revoke: ek token sirf ek baar use hoga
  const { count } = await prisma.refreshToken.updateMany({
    where: { id: row.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (count === 0) {
    await revokeFamily(row.familyId); // purana token reuse hua, poora session band
    throw invalid;
  }

  const isMember = row.user.memberships.some((m) => m.organizationId === row.organizationId);
  if (!row.user.isActive || !isMember) throw invalid;

  return issueTokens(row.userId, row.organizationId, row.familyId);
}

export async function logoutService(token: string) {
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (row) await revokeFamily(row.familyId);
}
