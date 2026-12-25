import { Request, Response } from "express";
import { z } from "zod";
import * as profileService from "./customerProfile.service.js";
import { handleError } from "../../utils/error.js";

const updateSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().toLowerCase().email().max(190),
    currentPassword: z.string().max(128),
  })
  .partial()
  .refine((data) => data.name || data.email, { message: "Nothing to update" });

const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

export async function getProfile(req: Request, res: Response) {
  try {
    const profile = await profileService.getProfileService(req.auth!.userId);
    return res.status(200).json({ data: profile });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function updateProfile(req: Request, res: Response) {
  try {
    const data = updateSchema.parse(req.body);
    const profile = await profileService.updateProfileService(req.auth!.userId, req.auth!.organizationId!, data);
    return res.status(200).json({ message: "Profile updated", data: profile });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function changePassword(req: Request, res: Response) {
  try {
    const { currentPassword, newPassword } = passwordSchema.parse(req.body);
    await profileService.changePasswordService(req.auth!.userId, currentPassword, newPassword);
    return res.status(200).json({ message: "Password changed. Please log in again." });
  } catch (error) {
    return handleError(res, error);
  }
}