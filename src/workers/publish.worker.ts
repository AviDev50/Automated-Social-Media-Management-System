import { UnrecoverableError, Worker } from "bullmq";
import prisma from "../config/db.js";
import { enqueuePostTarget, PUBLISH_QUEUE_NAME, PublishJobData } from "../config/queue.js";
import { createRedisConnection } from "../config/redis.js";
import { publishForPlatform } from "../publishers/index.js";
import { PublishError } from "../publishers/types.js";
import { decryptSecret } from "../utils/crypto.js";

const RECONCILE_INTERVAL_MS = 5 * 60 * 1000;

async function processPublishJob(postPlatformId: string, attemptNumber: number) {
  // Atomically claim the target only if it is still scheduled/queued
  const claimed = await prisma.postPlatform.updateMany({
    where: {
      id: postPlatformId,
      status: { in: ["SCHEDULED", "QUEUED"] },
    },
    data: { status: "PROCESSING", claimedAt: new Date() },
  });
  if (claimed.count === 0) return;

  const target = await prisma.postPlatform.findUnique({
    where: { id: postPlatformId },
    include: {
      socialAccount: true,
      post: {
        include: {
          organization: { select: { status: true } },
          media: {
            orderBy: { sortOrder: "asc" },
            include: { media: { select: { url: true, mimeType: true } } },
          },
        },
      },
    },
  });

  if (!target) return;

  const log = await prisma.publishingLog.create({
    data: {
      postPlatformId: target.id,
      attemptNumber,
      status: "PROCESSING",
    },
  });

  try {
    if (target.post.organization.status !== "APPROVED") {
      throw new PublishError("Organization is not approved", false, "ORG_NOT_APPROVED");
    }
    if (!target.socialAccount.isActive) {
      throw new PublishError("Social account is disconnected", false, "ACCOUNT_DISCONNECTED");
    }

    const accessToken = decryptSecret(target.socialAccount.accessTokenEncrypted);
    const result = await publishForPlatform(target.socialAccount.platform, {
      externalAccountId: target.socialAccount.externalAccountId,
      accessToken,
      text: target.caption ?? target.post.content,
      media: target.post.media.map((pm) => pm.media),
    });

    await prisma.$transaction([
      prisma.postPlatform.update({
        where: { id: target.id },
        data: {
          status: "PUBLISHED",
          publishedAt: new Date(),
          externalPostId: result.externalPostId,
          lastError: null,
        },
      }),
      prisma.publishingLog.update({
        where: { id: log.id },
        data: { status: "PUBLISHED", completedAt: new Date() },
      }),
    ]);
  } catch (error) {
    const isPublishError = error instanceof PublishError;
    const message = error instanceof Error ? error.message : "Unexpected publishing error";
    const code = isPublishError ? error.code : "UNKNOWN_ERROR";
    const isRetryable = isPublishError ? error.isRetryable : true;

    await prisma.$transaction([
      prisma.postPlatform.update({
        where: { id: target.id },
        data: {
          status: isRetryable ? "QUEUED" : "FAILED",
          lastError: message,
        },
      }),
      prisma.publishingLog.update({
        where: { id: log.id },
        data: {
          status: "FAILED",
          errorCode: code,
          errorMessage: message,
          completedAt: new Date(),
        },
      }),
    ]);

    if (!isRetryable) {
      throw new UnrecoverableError(message);
    }
    throw error;
  }
}

export async function reconcileScheduledTargets() {
  const horizon = new Date(Date.now() + 15 * 60 * 1000);
  const dueTargets = await prisma.postPlatform.findMany({
    where: {
      status: "SCHEDULED",
      scheduledAt: { lte: horizon },
    },
    select: { id: true, scheduledAt: true },
    take: 200,
  });

  for (const target of dueTargets) {
    if (!target.scheduledAt) continue;
    await enqueuePostTarget(target.id, target.scheduledAt).catch(() => undefined);
  }
}

export function startPublishWorker() {
  const worker = new Worker<PublishJobData>(
    PUBLISH_QUEUE_NAME,
    async (job) => {
      await processPublishJob(job.data.postPlatformId, job.attemptsMade + 1);
    },
    {
      connection: createRedisConnection(),
      concurrency: 5,
    },
  );

  worker.on("failed", async (job, err) => {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 1;
    if (job.attemptsMade >= maxAttempts) {
      await prisma.postPlatform
        .updateMany({
          where: { id: job.data.postPlatformId, status: { in: ["QUEUED", "PROCESSING"] } },
          data: { status: "FAILED", lastError: err.message },
        })
        .catch(() => undefined);
    }
  });

  // Pick up any overdue/upcoming scheduled posts immediately on startup
  reconcileScheduledTargets().catch((err) => console.error("Initial reconciler error:", err));

  const reconciler = setInterval(() => {
    reconcileScheduledTargets().catch((err) => console.error("Reconciler error:", err));
  }, RECONCILE_INTERVAL_MS);

  console.log("Publish worker started");
  return { worker, reconciler };
}

// Allow running standalone: tsx src/workers/publish.worker.ts
const isDirectRun = process.argv[1]?.includes("publish.worker");
if (isDirectRun) {
  startPublishWorker();
}
