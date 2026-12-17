import { expect, test } from '@playwright/test';

const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:4000';
const TENANT_URL = process.env['E2E_TENANT_URL'] ?? 'http://localhost:3001';
const MASTER_URL = process.env['E2E_MASTER_URL'] ?? 'http://localhost:3002';
const DEV_PASSWORD = process.env['SEED_DEV_PASSWORD'] ?? 'CounterDesk#Dev2026!';

test.use({ trace: 'off' });

test.describe('Cross-Dashboard Live Flow (Master + Owner + Technician)', () => {
  test.setTimeout(60_000);

  test('master creates tenant -> owner logs in -> adds customer -> books appointment -> tech updates card -> owner sees it -> master suspends tenant -> tenant blocked', async ({
    browser,
  }) => {
    const masterContext = await browser.newContext({ serviceWorkers: 'block' });
    const ownerContext = await browser.newContext({ serviceWorkers: 'block' });
    const techContext = await browser.newContext({ serviceWorkers: 'block' });

    const masterPage = await masterContext.newPage();
    const ownerPage = await ownerContext.newPage();
    const techPage = await techContext.newPage();

    try {
      // 1. Master logs in and creates tenant
      await masterPage.goto(`${MASTER_URL}/login`);
      await masterPage.getByLabel(/email/i).fill('admin@counterdesk.local');
      await masterPage.getByLabel(/password/i).fill(DEV_PASSWORD);
      await masterPage.getByRole('button', { name: /sign in|log in/i }).click();
      await expect(masterPage).not.toHaveURL(/\/login/, { timeout: 15_000 });

      const masterTokensRaw = await masterPage.evaluate(() =>
        window.localStorage.getItem('counterdesk_master_tokens'),
      );
      expect(masterTokensRaw).toBeTruthy();
      const masterToken = (JSON.parse(masterTokensRaw!) as { accessToken: string }).accessToken;

      const uniqueSuffix = Date.now();
      const e2eEmail = `owner.${uniqueSuffix}@e2e.local`;
      const createTenantRes = await masterPage.request.post(`${API_URL}/admin/v1/tenants`, {
        headers: { Authorization: `Bearer ${masterToken}` },
        data: {
          business_name: `E2E Repair ${uniqueSuffix}`,
          business_type_key: 'repair',
          owner_name: 'E2E Owner',
          owner_email: e2eEmail,
          owner_password: DEV_PASSWORD,
          plan_key: 'growth',
        },
      });
      expect(createTenantRes.status()).toBe(201);
      const createdTenant = (await createTenantRes.json()) as { id: string; business_name: string };

      await masterPage.goto(`${MASTER_URL}/super-admin/tenants`);
      await expect(masterPage.getByText(createdTenant.business_name)).toBeVisible({ timeout: 15_000 });

      // 2. Owner logs in on Tenant origin (:3001)
      await ownerPage.goto(`${TENANT_URL}/login`);
      await ownerPage.getByRole('button', { name: /Continue as Shop Owner/i }).click();
      await ownerPage.getByRole('button', { name: /Sign in with password/i }).click();
      await ownerPage.getByLabel(/Phone or email/i).fill('owner@srimobile.local');
      await ownerPage.getByLabel(/Password/i).fill(DEV_PASSWORD);
      await ownerPage.getByRole('button', { name: /^Sign in$/i }).click();
      await expect(ownerPage).not.toHaveURL(/\/login/, { timeout: 15_000 });

      const ownerTokensRaw = await ownerPage.evaluate(() =>
        window.localStorage.getItem('counterdesk_tenant_tokens'),
      );
      expect(ownerTokensRaw).toBeTruthy();
      const ownerToken = (JSON.parse(ownerTokensRaw!) as { accessToken: string }).accessToken;

      // 3. Owner adds customer, books appointment, creates card assigned to technician
      const phone = `+9198${String(uniqueSuffix).slice(-8)}`;
      const custRes = await ownerPage.request.post(`${API_URL}/api/v1/customers`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
        data: { name: `E2E Customer ${uniqueSuffix}`, phone },
      });
      expect(custRes.status()).toBe(201);
      const customer = (await custRes.json()) as { id: string; name: string };

      await ownerPage.goto(`${TENANT_URL}/owner/customers`);
      await expect(ownerPage.getByText(customer.name)).toBeVisible({ timeout: 15_000 });

      const teamRes = await ownerPage.request.get(`${API_URL}/api/v1/team`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      const teamJson = (await teamRes.json()) as {
        members: Array<{ user_id: string; role: string }>;
      };
      const techUserId = teamJson.members.find((m) => m.role === 'practitioner')!.user_id;

      const apptRes = await ownerPage.request.post(`${API_URL}/api/v1/appointments`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
        data: {
          customer_id: customer.id,
          service: 'Screen replacement',
          starts_at: new Date().toISOString(),
          practitioner_user_id: techUserId,
          price_minor: 350000,
        },
      });
      expect(apptRes.status()).toBe(201);

      const cardRes = await ownerPage.request.post(`${API_URL}/api/v1/cards`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
        data: {
          customer_id: customer.id,
          practitioner_user_id: techUserId,
          item: `Galaxy S24 E2E-${uniqueSuffix}`,
          issue: 'Broken screen',
          amount_minor: 350000,
          advance_minor: 50000,
        },
      });
      expect(cardRes.status()).toBe(201);
      const card = (await cardRes.json()) as { id: string; number: string };

      await ownerPage.goto(`${TENANT_URL}/owner/cards`);
      await expect(ownerPage.getByText(card.number)).toBeVisible({ timeout: 15_000 });

      // 4. Technician logs in and updates card status to "ready"
      await techPage.goto(`${TENANT_URL}/login`);
      await techPage.getByRole('button', { name: /Continue as Employee/i }).click();
      await techPage.getByRole('button', { name: /Sign in with password/i }).click();
      await techPage.getByLabel(/Phone or email/i).fill('tech@srimobile.local');
      await techPage.getByLabel(/Password/i).fill(DEV_PASSWORD);
      await techPage.getByRole('button', { name: /^Sign in$/i }).click();
      await expect(techPage).not.toHaveURL(/\/login/, { timeout: 15_000 });

      const techTokensRaw = await techPage.evaluate(() =>
        window.localStorage.getItem('counterdesk_tenant_tokens'),
      );
      const techToken = (JSON.parse(techTokensRaw!) as { accessToken: string }).accessToken;

      const statusRes = await techPage.request.post(`${API_URL}/api/v1/cards/${card.id}/status`, {
        headers: { Authorization: `Bearer ${techToken}` },
        data: { status: 'ready' },
      });
      expect(statusRes.status()).toBe(200);

      // 5. Owner sees the updated status ("Ready for pickup")
      await ownerPage.reload();
      await expect(ownerPage.getByText('Ready for pickup').first()).toBeVisible({ timeout: 15_000 });

      // 6. Master suspends the created tenant -> tenant writes are blocked (403)
      const suspendRes = await masterPage.request.post(
        `${API_URL}/admin/v1/tenants/${createdTenant.id}/suspend`,
        {
          headers: { Authorization: `Bearer ${masterToken}` },
          data: { reason: 'E2E suspension check' },
        },
      );
      expect(suspendRes.status()).toBe(201);

      const newOwnerLogin = await ownerPage.request.post(`${API_URL}/api/v1/auth/login`, {
        data: { identifier: e2eEmail, password: DEV_PASSWORD },
      });
      const newOwnerToken = ((await newOwnerLogin.json()) as { access_token: string }).access_token;

      const blockedRes = await ownerPage.request.post(`${API_URL}/api/v1/customers`, {
        headers: { Authorization: `Bearer ${newOwnerToken}` },
        data: { name: 'Blocked Write', phone: '+919800099887' },
      });
      expect(blockedRes.status()).toBe(403);
    } finally {
      await Promise.allSettled([
        masterPage.close(),
        ownerPage.close(),
        techPage.close(),
      ]);
    }
  });
});
