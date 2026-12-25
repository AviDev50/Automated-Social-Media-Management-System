import { createHash, randomBytes, randomUUID } from "crypto";
import argon2 from "argon2";
import jwt from "jsonwebtoken";
import prisma from "../../config/db.js";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/error.js";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

// unknown email par bhi verify chale, taaki timing se account pata na chale
const dummyHash = argon2.hash(randomBytes(32).toString("hex"));

async function issueTokens(userId: string, organizationId: string | null, familyId: string) {
  const refreshToken = randomBytes(48).toString("base64url");
  const refreshTokenExpiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);

  await prisma.refreshToken.create({
    data: {
      userId,
      organizationId,
      familyId,
      tokenHash: sha256(refreshToken),
      expiresAt: refreshTokenExpiresAt,
    },
  });

  const accessToken = jwt.sign({ org: organizationId }, env.JWT_ACCESS_SECRET, {
    subject: userId,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    algorithm: "HS256",
  });

  return {
    tokenType: "Bearer",
    accessToken,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    refreshToken,
    refreshTokenExpiresAt,
  };
}

async function revokeFamily(familyId: string) {
  await prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

const STATUS_MESSAGE = {
  PENDING: "Your account is waiting for admin approval",
  REJECTED: "Your registration was rejected",
  SUSPENDED: "Your account is suspended",
};

export async function registerService(name: string, email: string, password: string) {
  await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: await argon2.hash(password),
      memberships: { create: { role: "OWNER", organization: { create: { name } } } },
    },
  });
}

export async function loginService(email: string, password: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { memberships: { include: { organization: true } } },
  });
  const valid = await argon2.verify(user?.passwordHash ?? (await dummyHash), password);
  if (!user?.isActive || !valid) throw new AppError(401, "Invalid email or password");

  const profile = { id: user.id, name: user.name, email: user.email };

  if (user.isSuperAdmin) {
    const tokens = await issueTokens(user.id, null, randomUUID());
    return { ...tokens, user: { ...profile, role: "SUPER_ADMIN", organizationId: null } };
  }

  const membership = user.memberships[0];
  if (!membership) throw new AppError(401, "Invalid email or password");

  const { organization } = membership;
  if (organization.status !== "APPROVED") {
    throw new AppError(403, STATUS_MESSAGE[organization.status]);
  }

  const tokens = await issueTokens(user.id, organization.id, randomUUID());
  return { ...tokens, user: { ...profile, role: membership.role, organizationId: organization.id } };
}

export async function refreshTokenService(token: string) {
  const invalid = new AppError(401, "Please log in again");

  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { memberships: { include: { organization: true } } } } },
  });
  if (!row || row.expiresAt < new Date()) throw invalid;

  // atomic revoke: ek token sirf ek baar use hoga
  const { count } = await prisma.refreshToken.updateMany({
    where: { id: row.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (count === 0) {
    await revokeFamily(row.familyId);
    throw invalid;
  }

  const approved = row.user.memberships.some(
    (m) => m.organizationId === row.organizationId && m.organization.status === "APPROVED",
  );
  if (!row.user.isActive || (!row.user.isSuperAdmin && !approved)) throw invalid;

  return issueTokens(row.userId, row.organizationId, row.familyId);
}

export async function logoutService(token: string) {
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (row) await revokeFamily(row.familyId);
}