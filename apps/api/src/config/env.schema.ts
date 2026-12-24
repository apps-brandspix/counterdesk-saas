import { z } from 'zod';

const optionalNonEmpty = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), schema.optional());

const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().optional(),
  API_PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1),
  MONGODB_DB_NAME: z.string().min(1).default('counterdesk'),
  TENANT_ORIGIN: z.string().url().optional(),
  MASTER_ORIGIN: z.string().url().optional(),
  JWT_TENANT_SECRET: z.string().min(16),
  JWT_MASTER_SECRET: z.string().min(16),
  OTP_HMAC_SECRET: z.string().min(16).optional(),
  CLINIC_ENCRYPTION_KEY: z.string().min(16).optional(),
  ADMIN_BOOTSTRAP_EMAIL: optionalNonEmpty(z.string().email()),
  ADMIN_BOOTSTRAP_PASSWORD: optionalNonEmpty(z.string().min(12)),
  ADMIN_BOOTSTRAP_NAME: optionalNonEmpty(z.string().min(2).max(120)),
  ADMIN_BOOTSTRAP_RESET_MFA: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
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

export const envSchema = baseEnvSchema.superRefine((data, ctx) => {
  if (data.NODE_ENV === 'production') {
    if (!data.TENANT_ORIGIN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['TENANT_ORIGIN'],
        message: 'TENANT_ORIGIN is required in production',
      });
    }
    if (!data.MASTER_ORIGIN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MASTER_ORIGIN'],
        message: 'MASTER_ORIGIN is required in production',
      });
    }
  }
});

export type AppEnv = Omit<z.infer<typeof baseEnvSchema>, 'TENANT_ORIGIN' | 'MASTER_ORIGIN'> & {
  TENANT_ORIGIN: string;
  MASTER_ORIGIN: string;
};

export function validateEnv(config: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return {
    ...parsed.data,
    TENANT_ORIGIN: (parsed.data.TENANT_ORIGIN ?? 'http://localhost:3001').replace(/\/+$/, ''),
    MASTER_ORIGIN: (parsed.data.MASTER_ORIGIN ?? 'http://localhost:3002').replace(/\/+$/, ''),
  };
}
