import { Redis } from "ioredis";
import { env } from "./env.js";

export function createRedisConnection() {
  return new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: true,
  });
}

export const redis = createRedisConnection();
