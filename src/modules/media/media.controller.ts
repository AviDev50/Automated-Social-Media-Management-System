import { Request, Response } from "express";
import { z } from "zod";
import * as mediaService from "./media.service.js";
import { handleError } from "../../utils/error.js";

const signatureSchema = z.object({
  resourceType: z.enum(["image", "video"]).default("image"),
});

const registerSchema = z.object({
  providerAssetId: z.string().trim().min(1).max(255),
  url: z.string().url().max(2048),
  mimeType: z.string().trim().toLowerCase().min(3).max(100),
  sizeBytes: z.coerce.number().int().positive().max(500 * 1024 * 1024).optional(),
  durationSeconds: z.coerce.number().int().positive().max(3600).optional(),
});

export async function createUploadSignature(req: Request, res: Response) {
  try {
    const { resourceType } = signatureSchema.parse(req.body ?? {});
    const data = await mediaService.createUploadSignatureService(
      req.auth!.organizationId!,
      resourceType,
    );
    return res.status(200).json({ data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function registerMedia(req: Request, res: Response) {
  try {
    const input = registerSchema.parse(req.body);
    const data = await mediaService.registerMediaService(
      req.auth!.organizationId!,
      req.auth!.userId,
      input,
    );
    return res.status(201).json({ message: "Media saved", data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listMedia(req: Request, res: Response) {
  try {
    const data = await mediaService.listMediaService(req.auth!.organizationId!);
    return res.status(200).json({ data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function deleteMedia(req: Request, res: Response) {
  try {
    await mediaService.deleteMediaService(req.auth!.organizationId!, String(req.params.id));
    return res.status(200).json({ message: "Media deleted" });
  } catch (error) {
    return handleError(res, error);
  }
}
