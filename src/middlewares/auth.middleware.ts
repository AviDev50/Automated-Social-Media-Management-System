import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import prisma from "../config/db.js";
import { env } from "../config/env.js";
import { AppError, handleError } from "../utils/error.js";

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; organizationId: string | null; isSuperAdmin: boolean };
    }
  }
}

export async function verifyToken(req: Request, res: Response, next: NextFunction) {
  try {
    const [scheme, token] = req.headers.authorization?.split(" ") ?? [];
    if (scheme !== "Bearer" || !token) throw new AppError(401, "Authentication required");

    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] }) as jwt.JwtPayload;
    } catch {
      throw new AppError(401, "Invalid or expired token");
    }

    const user = await prisma.user.findUnique({
      where: { id: String(payload.sub) },
      include: { memberships: { include: { organization: { select: { status: true } } } } },
    });
    if (!user?.isActive) throw new AppError(401, "Access revoked");

    // DB se check: suspend hote hi access band
    const member = user.memberships.find((m) => m.organizationId === payload.org);
    if (!user.isSuperAdmin && member?.organization.status !== "APPROVED") {
      throw new AppError(403, "Account is not approved");
    }

    req.auth = {
      userId: user.id,
      organizationId: member?.organizationId ?? null,
      isSuperAdmin: user.isSuperAdmin,
    };
    next();
  } catch (error) {
    handleError(res, error);
  }
}