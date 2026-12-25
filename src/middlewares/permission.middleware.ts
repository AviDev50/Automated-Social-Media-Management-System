import { Request, Response, NextFunction } from "express";

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.auth?.isSuperAdmin) return res.status(403).json({ message: "Permission denied" });
  next();
}

export function requireCustomer(req: Request, res: Response, next: NextFunction) {
  if (!req.auth?.organizationId) return res.status(403).json({ message: "Permission denied" });
  next();
}