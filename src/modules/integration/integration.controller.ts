import { Request, Response } from "express";
import { z } from "zod";
import * as integrationService from "./integration.service.js";
import { getIntegrationGuide, streamGuidePdf } from "./integrationGuide.service.js";
import { handleError } from "../../utils/error.js";

const providerSchema = z.enum(["CLOUDINARY", "META", "LINKEDIN"]);

const cloudinarySchema = z.object({
  cloudName: z.string().trim().min(2).max(120),
  apiKey: z.string().trim().min(4).max(120),
  apiSecret: z.string().trim().min(4).max(256),
  folderPrefix: z.string().trim().max(120).optional(),
});

const metaSchema = z.object({
  appId: z.string().trim().min(4).max(120),
  appSecret: z.string().trim().min(8).max(256),
});

const linkedInSchema = z.object({
  clientId: z.string().trim().min(4).max(120),
  clientSecret: z.string().trim().min(8).max(256),
});

export async function listIntegrations(req: Request, res: Response) {
  try {
    const data = await integrationService.listIntegrationsService(req.auth!.organizationId!);
    return res.status(200).json({ data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function upsertCloudinary(req: Request, res: Response) {
  try {
    const body = cloudinarySchema.parse(req.body);
    const { message, ...data } = await integrationService.upsertCloudinaryService(
      req.auth!.organizationId!,
      req.auth!.userId,
      body,
    );
    return res.status(200).json({ message, data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function upsertMeta(req: Request, res: Response) {
  try {
    const body = metaSchema.parse(req.body);
    const { message, ...data } = await integrationService.upsertMetaService(
      req.auth!.organizationId!,
      req.auth!.userId,
      body,
    );
    return res.status(200).json({ message, data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function upsertLinkedIn(req: Request, res: Response) {
  try {
    const body = linkedInSchema.parse(req.body);
    const { message, ...data } = await integrationService.upsertLinkedInService(
      req.auth!.organizationId!,
      req.auth!.userId,
      body,
    );
    return res.status(200).json({ message, data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function verifyIntegration(req: Request, res: Response) {
  try {
    const provider = providerSchema.parse(String(req.params.provider).toUpperCase());
    const { message, ...data } = await integrationService.verifyIntegrationService(
      req.auth!.organizationId!,
      provider,
    );
    return res.status(200).json({ message, data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function deleteIntegration(req: Request, res: Response) {
  try {
    const provider = providerSchema.parse(String(req.params.provider).toUpperCase());
    await integrationService.deleteIntegrationService(req.auth!.organizationId!, provider);
    return res.status(200).json({ message: `${provider} integration removed` });
  } catch (error) {
    return handleError(res, error);
  }
}

export function getGuideJson(req: Request, res: Response) {
  try {
    const provider = providerSchema.parse(String(req.params.provider).toUpperCase());
    return res.status(200).json({ data: getIntegrationGuide(provider) });
  } catch (error) {
    return handleError(res, error);
  }
}

export function downloadGuidePdf(req: Request, res: Response) {
  try {
    const provider = providerSchema.parse(String(req.params.provider).toUpperCase());
    const guide = getIntegrationGuide(provider);
    const filename = `${provider.toLowerCase()}-setup-guide.pdf`;

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "private, max-age=3600");

    streamGuidePdf(guide, res);
  } catch (error) {
    return handleError(res, error);
  }
}
