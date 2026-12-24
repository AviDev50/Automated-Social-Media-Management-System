import { Request, Response, CookieOptions } from "express";
import { z } from "zod";
import * as authService from "./auth.service.js";
import { env } from "../../config/env.js";
import { handleError } from "../../utils/error.js";

const COOKIE_NAME = "refresh_token";
const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/api/v1/auth",
};

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
  organizationId: z.string().optional(),
});

function sendTokens(res: Response, tokens: { accessToken: string; refreshToken: string }) {
  res.cookie(COOKIE_NAME, tokens.refreshToken, {
    ...cookieOptions,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000,
  });
  return res.status(200).json({ data: { accessToken: tokens.accessToken } });
}

export async function login(req: Request, res: Response) {
  try {
    const { email, password, organizationId } = loginSchema.parse(req.body);
    return sendTokens(res, await authService.loginService(email, password, organizationId));
  } catch (error) {
    return handleError(res, error);
  }
}

export async function refreshToken(req: Request, res: Response) {
  try {
    const token = String(req.cookies[COOKIE_NAME] ?? "");
    return sendTokens(res, await authService.refreshTokenService(token));
  } catch (error) {
    return handleError(res, error);
  }
}

export async function logout(req: Request, res: Response) {
  try {
    await authService.logoutService(String(req.cookies[COOKIE_NAME] ?? ""));
    res.clearCookie(COOKIE_NAME, cookieOptions);
    return res.status(200).json({ message: "Logged out" });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getMe(req: Request, res: Response) {
  return res.status(200).json({ data: req.auth });
}
