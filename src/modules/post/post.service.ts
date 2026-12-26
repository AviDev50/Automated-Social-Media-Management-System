import { PublishStatus } from "@prisma/client";
import prisma from "../../config/db.js";
import { enqueuePostTarget, removePostTargetJob } from "../../config/queue.js";
import { AppError } from "../../utils/error.js";

export type CreatePostInput = {
  title: string;
  content: string;
  mediaIds: string[];
  mode: "DRAFT" | "SCHEDULED";
  scheduledAt?: string;
  targets: Array<{
    socialAccountId: string;
    caption?: string;
    scheduledAt?: string;
  }>;
};

const postInclude = {
  media: {
    orderBy: { sortOrder: "asc" as const },
    include: {
      media: {
        select: {
          id: true,
          url: true,
          mimeType: true,
          durationSeconds: true,
        },
      },
    },
  },
  targets: {
    include: {
      socialAccount: {
        select: {
          id: true,
          platform: true,
          accountType: true,
          displayName: true,
          isActive: true,
        },
      },
    },
  },
};

function parseFutureDate(iso: string, label = "scheduledAt"): Date {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(400, `Invalid ${label} date`);
  }
  if (date.getTime() <= Date.now()) {
    throw new AppError(400, `${label} must be in the future`);
  }
  return date;
}

export async function createPostService(
  organizationId: string,
  userId: string,
  input: CreatePostInput,
) {
  const uniqueAccountIds = [...new Set(input.targets.map((t) => t.socialAccountId))];
  const uniqueMediaIds = [...new Set(input.mediaIds)];

  const accounts = await prisma.socialAccount.findMany({
    where: { organizationId, id: { in: uniqueAccountIds }, isActive: true },
    select: { id: true, platform: true },
  });
  if (accounts.length !== uniqueAccountIds.length) {
    throw new AppError(400, "One or more selected social accounts are invalid or disconnected");
  }
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  if (uniqueMediaIds.length > 0) {
    const mediaCount = await prisma.media.count({
      where: { organizationId, id: { in: uniqueMediaIds } },
    });
    if (mediaCount !== uniqueMediaIds.length) {
      throw new AppError(400, "One or more attached media items were not found");
    }
  }

  // Platform-specific validation before saving/scheduling
  for (const target of input.targets) {
    const account = accountById.get(target.socialAccountId)!;
    if (account.platform === "INSTAGRAM" && uniqueMediaIds.length === 0) {
      throw new AppError(400, "Instagram requires at least one image or video");
    }
  }

  const preparedTargets = input.targets.map((t) => {
    const effectiveSchedule = t.scheduledAt ?? input.scheduledAt;
    if (input.mode === "SCHEDULED" && !effectiveSchedule) {
      throw new AppError(400, "scheduledAt is required when scheduling a post");
    }
    const scheduledAt = effectiveSchedule ? parseFutureDate(effectiveSchedule) : null;
    const status: PublishStatus = input.mode === "SCHEDULED" ? "SCHEDULED" : "DRAFT";
    return {
      socialAccountId: t.socialAccountId,
      caption: t.caption ?? null,
      status,
      scheduledAt,
    };
  });

  const post = await prisma.post.create({
    data: {
      organizationId,
      createdById: userId,
      title: input.title,
      content: input.content,
      media: {
        create: uniqueMediaIds.map((mediaId, index) => ({
          mediaId,
          sortOrder: index,
        })),
      },
      targets: {
        create: preparedTargets,
      },
    },
    include: postInclude,
  });

  // Enqueue scheduled targets into BullMQ (DB remains source of truth if Redis hiccups)
  if (input.mode === "SCHEDULED") {
    for (const target of post.targets) {
      if (target.scheduledAt) {
        await enqueuePostTarget(target.id, target.scheduledAt).catch((err) => {
          console.error(`Failed to enqueue target ${target.id} immediately; reconciler will retry:`, err);
        });
      }
    }
  }

  return post;
}

export async function listPostsService(organizationId: string) {
  return prisma.post.findMany({
    where: { organizationId },
    include: postInclude,
    orderBy: { createdAt: "desc" },
  });
}

export async function getPostService(organizationId: string, postId: string) {
  const post = await prisma.post.findFirst({
    where: { id: postId, organizationId },
    include: {
      ...postInclude,
      targets: {
        include: {
          ...postInclude.targets.include,
          logs: { orderBy: { startedAt: "desc" }, take: 20 },
        },
      },
    },
  });
  if (!post) throw new AppError(404, "Post not found");
  return post;
}

export async function rescheduleTargetService(
  organizationId: string,
  postId: string,
  targetId: string,
  scheduledAtIso: string,
) {
  const target = await prisma.postPlatform.findFirst({
    where: { id: targetId, postId, post: { organizationId } },
    select: { id: true, status: true },
  });
  if (!target) throw new AppError(404, "Scheduled target not found");
  if (!["DRAFT", "SCHEDULED", "FAILED", "CANCELLED"].includes(target.status)) {
    throw new AppError(409, `Cannot reschedule a target in ${target.status} status`);
  }

  const scheduledAt = parseFutureDate(scheduledAtIso);
  const updated = await prisma.postPlatform.update({
    where: { id: target.id },
    data: { status: "SCHEDULED", scheduledAt, lastError: null, claimedAt: null },
  });

  await enqueuePostTarget(updated.id, scheduledAt).catch((err) => {
    console.error(`Failed to reschedule target ${updated.id} in queue; reconciler will retry:`, err);
  });

  return updated;
}

export async function cancelTargetService(
  organizationId: string,
  postId: string,
  targetId: string,
) {
  const target = await prisma.postPlatform.findFirst({
    where: { id: targetId, postId, post: { organizationId } },
    select: { id: true, status: true },
  });
  if (!target) throw new AppError(404, "Scheduled target not found");
  if (!["DRAFT", "SCHEDULED", "QUEUED"].includes(target.status)) {
    throw new AppError(409, `Cannot cancel a target in ${target.status} status`);
  }

  const updated = await prisma.postPlatform.update({
    where: { id: target.id },
    data: { status: "CANCELLED" },
  });

  await removePostTargetJob(updated.id).catch(() => undefined);
  return updated;
}

export async function deletePostService(organizationId: string, postId: string) {
  const post = await prisma.post.findFirst({
    where: { id: postId, organizationId },
    include: { targets: { select: { id: true, status: true } } },
  });
  if (!post) throw new AppError(404, "Post not found");

  if (post.targets.some((t) => t.status === "PROCESSING" || t.status === "PUBLISHED")) {
    throw new AppError(409, "Cannot delete a post that is processing or already published");
  }

  for (const target of post.targets) {
    await removePostTargetJob(target.id).catch(() => undefined);
  }

  await prisma.post.delete({ where: { id: post.id } });
}
