import { Queue } from "bullmq";
import { createRedisConnection } from "./redis.js";

export const PUBLISH_QUEUE_NAME = "post-publish";

export type PublishJobData = {
  postPlatformId: string;
};

let queueInstance: Queue<PublishJobData> | null = null;

export function getPublishQueue() {
  if (!queueInstance) {
    queueInstance = new Queue<PublishJobData>(PUBLISH_QUEUE_NAME, {
      connection: createRedisConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 60_000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      },
    });
  }
  return queueInstance;
}

export async function enqueuePostTarget(postPlatformId: string, scheduledAt: Date) {
  const queue = getPublishQueue();
  const existing = await queue.getJob(postPlatformId);
  if (existing) {
    await existing.remove().catch(() => undefined);
  }
  const delay = Math.max(0, scheduledAt.getTime() - Date.now());
  await queue.add("publish", { postPlatformId }, { jobId: postPlatformId, delay });
}

export async function removePostTargetJob(postPlatformId: string) {
  const queue = getPublishQueue();
  const existing = await queue.getJob(postPlatformId);
  if (existing) {
    await existing.remove().catch(() => undefined);
  }
}
