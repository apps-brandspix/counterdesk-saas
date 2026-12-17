import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 15000,
    env: {
      NODE_ENV: 'test',
      ...(process.env['TEST_MONGODB_URI'] || process.env['MONGODB_URI']
        ? { MONGODB_URI: process.env['TEST_MONGODB_URI'] ?? process.env['MONGODB_URI'] }
        : {}),
      MONGODB_DB_NAME: process.env['MONGODB_DB_NAME'] ?? 'counterdesk_test',
      JWT_TENANT_SECRET:
        process.env['JWT_TENANT_SECRET'] ?? 'test-tenant-secret-key-min-16',
      JWT_MASTER_SECRET:
        process.env['JWT_MASTER_SECRET'] ?? 'test-master-secret-key-min-16',
      OTP_HMAC_SECRET:
        process.env['OTP_HMAC_SECRET'] ?? 'test-otp-hmac-secret-min-16',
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
