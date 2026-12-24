import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import type { Role } from "@prisma/client";
import prisma from "../config/db.js";
import { env } from "../config/env.js";
import { AppError, handleError } from "../utils/error.js";

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; organizationId: string; role: Role };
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

    const member = await prisma.membership.findUnique({
      where: { userId_organizationId: { userId: String(payload.sub), organizationId: String(payload.org) } },
      include: { user: { select: { isActive: true } } },
    });
    if (!member?.user.isActive) throw new AppError(401, "Access revoked");

    req.auth = { userId: member.userId, organizationId: member.organizationId, role: member.role };
    next();
  } catch (error) {
    handleError(res, error);
  }
}
