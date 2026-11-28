import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('*'),
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_SSL: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  JWT_SECRET: z.string().min(32).default('dev-only-jwt-secret-key-please-override-in-production-env'),
  JWT_EXPIRES_IN_HOURS: z.coerce.number().int().positive().max(168).default(12),
  BOOTSTRAP_ADMIN_USERNAME: z.string().min(3).default('admin'),
  BOOTSTRAP_ADMIN_KEY: z.string().min(8).optional(),
  STORAGE_PROVIDER: z.enum(['supabase', 'local']).default('local'),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  SUPABASE_STORAGE_BUCKET: z.string().min(1).default('anshul-drive-private'),
  LOCAL_STORAGE_DIR: z.string().min(1).default('./uploads-dev'),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
