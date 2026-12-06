import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
// server/.env (works from src/config and from dist/)
export const SERVER_ROOT = path.resolve(here, here.includes(`${path.sep}src${path.sep}`) ? '../..' : '..');
dotenv.config({ path: path.join(SERVER_ROOT, '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().url(),
  TEST_DATABASE_URL: z.string().url().optional(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('12h'),
  CLIENT_URL: z.string().url().default('http://localhost:5173'),
  BUSINESS_TIMEZONE: z.string().default('Asia/Kolkata'),
  SEED_ADMIN_NAME: z.string().default('Admin'),
  SEED_ADMIN_USERNAME: z
    .string()
    .regex(/^[a-z0-9._-]{3,50}$/, 'lowercase letters, numbers, dot, dash or underscore (3-50)')
    .default('admin'),
  SEED_ADMIN_PASSWORD: z.string().min(8).default('admin@123'),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  UPLOAD_DIR: z.string().default('./uploads'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
/** Running inside a Vercel serverless function (read-only filesystem, short-lived instances). */
export const isVercel = Boolean(process.env.VERCEL);
export const databaseUrl = isTest && env.TEST_DATABASE_URL ? env.TEST_DATABASE_URL : env.DATABASE_URL;
export const uploadDir = path.resolve(SERVER_ROOT, env.UPLOAD_DIR);
export const cloudinaryEnabled = Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
