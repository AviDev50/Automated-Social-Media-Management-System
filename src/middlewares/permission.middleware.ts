import { Request, Response, NextFunction } from "express";
import type { Role } from "@prisma/client";

const PERMISSIONS = {
  "account:manage": ["ADMIN"],
  "post:read": ["ADMIN", "CONTENT_MANAGER"],
  "post:write": ["ADMIN", "CONTENT_MANAGER"],
  "post:retry": ["ADMIN"],
  "log:read": ["ADMIN", "CONTENT_MANAGER"],
} satisfies Record<string, Role[]>;

export function checkPermission(permission: keyof typeof PERMISSIONS) {
  return (req: Request, res: Response, next: NextFunction) => {
    const allowed: Role[] = PERMISSIONS[permission];
    if (!req.auth || !allowed.includes(req.auth.role)) {
      return res.status(403).json({ message: "Permission denied" });
    }
    next();
  };
}
