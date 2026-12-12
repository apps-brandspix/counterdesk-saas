import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL:
        process.env['TEST_DATABASE_URL'] ??
        process.env['DATABASE_URL'] ??
        'postgres://postgres:postgres@localhost:5432/counterdesk_test',
      REDIS_URL: process.env['REDIS_URL'] ?? 'redis://localhost:6379',
      JWT_TENANT_SECRET:
        process.env['JWT_TENANT_SECRET'] ?? 'test-tenant-secret-key-min-16',
      JWT_MASTER_SECRET:
        process.env['JWT_MASTER_SECRET'] ?? 'test-master-secret-key-min-16',
      CLINIC_ENCRYPTION_KEY:
        process.env['CLINIC_ENCRYPTION_KEY'] ?? 'test-encryption-key-at-least-32-chars!!',
      RAZORPAY_WEBHOOK_SECRET:
        process.env['RAZORPAY_WEBHOOK_SECRET'] ?? 'rzp_test_webhook_secret',
      STRIPE_WEBHOOK_SECRET:
        process.env['STRIPE_WEBHOOK_SECRET'] ?? 'whsec_test_stripe_secret',
      SKIP_HEALTH_DEPS: process.env['SKIP_HEALTH_DEPS'] ?? 'true',
    },
  },
});
