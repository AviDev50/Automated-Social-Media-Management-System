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
});

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email().max(190),
  password: z.string().min(8).max(128),
});

// mobile app: refresh token body mein. web: sirf httpOnly cookie
function sendTokens(res: Response, tokens: { accessToken: string; refreshToken: string }, inBody: boolean) {
  if (inBody) {
    return res.status(200).json({ data: tokens });
  }
  res.cookie(COOKIE_NAME, tokens.refreshToken, {
    ...cookieOptions,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000,
  });
  return res.status(200).json({ data: { accessToken: tokens.accessToken } });
}

const tokenBodySchema = z.object({ refreshToken: z.string().min(1).max(200).optional() });

function readRefreshToken(req: Request) {
  const { refreshToken } = tokenBodySchema.parse(req.body ?? {});
  return { token: refreshToken ?? String(req.cookies[COOKIE_NAME] ?? ""), fromBody: !!refreshToken };
}

export async function register(req: Request, res: Response) {
  try {
    const { name, email, password } = registerSchema.parse(req.body);
    await authService.registerService(name, email, password);
    return res.status(201).json({ message: "Registration received. Waiting for admin approval." });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function login(req: Request, res: Response) {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const isMobile = req.get("x-client-type") === "mobile";
    return sendTokens(res, await authService.loginService(email, password), isMobile);
  } catch (error) {
    return handleError(res, error);
  }
}

export async function refreshToken(req: Request, res: Response) {
  try {
    // body mein tabhi wapas jayega jab body se aaya ho, cookie wala token kabhi expose nahi hoga
    const { token, fromBody } = readRefreshToken(req);
    return sendTokens(res, await authService.refreshTokenService(token), fromBody);
  } catch (error) {
    return handleError(res, error);
  }
}

export async function logout(req: Request, res: Response) {
  try {
    await authService.logoutService(readRefreshToken(req).token);
    res.clearCookie(COOKIE_NAME, cookieOptions);
    return res.status(200).json({ message: "Logged out" });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getMe(req: Request, res: Response) {
  return res.status(200).json({ data: req.auth });
}