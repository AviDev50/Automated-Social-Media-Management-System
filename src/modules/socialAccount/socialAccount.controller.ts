import { Request, Response } from "express";
import { z } from "zod";
import * as socialAccountService from "./socialAccount.service.js";
import { env } from "../../config/env.js";
import { AppError, handleError } from "../../utils/error.js";

const callbackQuerySchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});

function buildFrontendRedirect(params: Record<string, string>) {
  const url = new URL("/integrations", env.CORS_ORIGIN);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  return url.toString();
}

export async function getRedirectUris(_req: Request, res: Response) {
  return res.status(200).json({ data: socialAccountService.getRedirectUrisService() });
}

export async function listSocialAccounts(req: Request, res: Response) {
  try {
    const data = await socialAccountService.listSocialAccountsService(req.auth!.organizationId!);
    return res.status(200).json({ data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function disconnectSocialAccount(req: Request, res: Response) {
  try {
    await socialAccountService.disconnectSocialAccountService(req.auth!.organizationId!, String(req.params.id));
    return res.status(200).json({ message: "Social account disconnected" });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function connectMeta(req: Request, res: Response) {
  try {
    const data = await socialAccountService.initiateMetaConnectService(
      req.auth!.userId,
      req.auth!.organizationId!,
    );
    return res.status(200).json({ data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function metaCallback(req: Request, res: Response) {
  if (req.query.error) {
    return res.redirect(buildFrontendRedirect({ provider: "meta", error: "access_denied" }));
  }

  try {
    const { code, state } = callbackQuerySchema.parse(req.query);
    const { connectedCount } = await socialAccountService.handleMetaCallbackService(code, state);
    return res.redirect(
      buildFrontendRedirect({ provider: "meta", connected: "true", count: String(connectedCount) }),
    );
  } catch (error) {
    const msg = error instanceof AppError ? error.message : "meta_connection_failed";
    return res.redirect(buildFrontendRedirect({ provider: "meta", error: msg }));
  }
}

export async function connectLinkedIn(req: Request, res: Response) {
  try {
    const data = await socialAccountService.initiateLinkedInConnectService(
      req.auth!.userId,
      req.auth!.organizationId!,
    );
    return res.status(200).json({ data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function linkedInCallback(req: Request, res: Response) {
  if (req.query.error) {
    return res.redirect(buildFrontendRedirect({ provider: "linkedin", error: "access_denied" }));
  }

  try {
    const { code, state } = callbackQuerySchema.parse(req.query);
    const { connectedCount } = await socialAccountService.handleLinkedInCallbackService(code, state);
    return res.redirect(
      buildFrontendRedirect({ provider: "linkedin", connected: "true", count: String(connectedCount) }),
    );
  } catch (error) {
    const msg = error instanceof AppError ? error.message : "linkedin_connection_failed";
    return res.redirect(buildFrontendRedirect({ provider: "linkedin", error: msg }));
  }
}
