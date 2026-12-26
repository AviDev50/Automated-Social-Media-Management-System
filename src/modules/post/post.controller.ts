import { Request, Response } from "express";
import { z } from "zod";
import * as postService from "./post.service.js";
import { handleError } from "../../utils/error.js";

const targetSchema = z.object({
  socialAccountId: z.string().min(1),
  caption: z.string().max(5000).optional(),
  scheduledAt: z.string().datetime({ offset: true }).optional(),
});

const createPostSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().max(5000).default(""),
  mediaIds: z.array(z.string().min(1)).max(10).default([]),
  mode: z.enum(["DRAFT", "SCHEDULED"]).default("SCHEDULED"),
  scheduledAt: z.string().datetime({ offset: true }).optional(),
  targets: z.array(targetSchema).min(1).max(20),
});

const rescheduleSchema = z.object({
  scheduledAt: z.string().datetime({ offset: true }),
});

export async function createPost(req: Request, res: Response) {
  try {
    const input = createPostSchema.parse(req.body);
    const data = await postService.createPostService(
      req.auth!.organizationId!,
      req.auth!.userId,
      input,
    );
    return res.status(201).json({ message: "Post created", data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function listPosts(req: Request, res: Response) {
  try {
    const data = await postService.listPostsService(req.auth!.organizationId!);
    return res.status(200).json({ data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function getPost(req: Request, res: Response) {
  try {
    const data = await postService.getPostService(req.auth!.organizationId!, String(req.params.id));
    return res.status(200).json({ data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function rescheduleTarget(req: Request, res: Response) {
  try {
    const { scheduledAt } = rescheduleSchema.parse(req.body);
    const data = await postService.rescheduleTargetService(
      req.auth!.organizationId!,
      String(req.params.id),
      String(req.params.targetId),
      scheduledAt,
    );
    return res.status(200).json({ message: "Post target rescheduled", data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function cancelTarget(req: Request, res: Response) {
  try {
    const data = await postService.cancelTargetService(
      req.auth!.organizationId!,
      String(req.params.id),
      String(req.params.targetId),
    );
    return res.status(200).json({ message: "Post target cancelled", data });
  } catch (error) {
    return handleError(res, error);
  }
}

export async function deletePost(req: Request, res: Response) {
  try {
    await postService.deletePostService(req.auth!.organizationId!, String(req.params.id));
    return res.status(200).json({ message: "Post deleted" });
  } catch (error) {
    return handleError(res, error);
  }
}
