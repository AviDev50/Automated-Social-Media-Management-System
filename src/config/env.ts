import 'dotenv/config';
import { z } from 'zod';

export const env = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(4000),
    DATABASE_URL: z.string().min(1),
    JWT_ACCESS_SECRET: z.string().min(32),
    ENCRYPTION_KEY: z
      .string()
      .refine((v) => Buffer.from(v, 'base64').length === 32, 'ENCRYPTION_KEY must be a base64-encoded 32-byte key'),
    REDIS_URL: z.string().url().default('redis://127.0.0.1:6379'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
    CORS_ORIGIN: z.string().url(),
    MOBILE_REDIRECT_URI: z.string().url().optional(),
    APP_BASE_URL: z.string().url().default('http://localhost:4000'),
    META_GRAPH_VERSION: z.string().min(2).default('v21.0'),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  })
  .parse(process.env);
