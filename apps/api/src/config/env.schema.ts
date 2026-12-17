import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  MONGODB_DB_NAME: z.string().min(1).default('counterdesk'),
  TENANT_ORIGIN: z.string().url().default('http://localhost:3001'),
  MASTER_ORIGIN: z.string().url().default('http://localhost:3002'),
  JWT_TENANT_SECRET: z.string().min(16),
  JWT_MASTER_SECRET: z.string().min(16),
  OTP_HMAC_SECRET: z.string().min(16).optional(),
  CLINIC_ENCRYPTION_KEY: z.string().min(16).optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  GST_TAX_RATE_BPS: z.coerce.number().int().min(0).max(5000).default(1800),
  SKIP_HEALTH_DEPS: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}
