import { expect, test } from '@playwright/test';

const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:4000';
const TENANT_URL = process.env['E2E_TENANT_URL'] ?? 'http://localhost:3001';
const MASTER_URL = process.env['E2E_MASTER_URL'] ?? 'http://localhost:3002';
const DEV_PASSWORD = process.env['SEED_DEV_PASSWORD'] ?? 'CounterDesk#Dev2026!';

test.use({ trace: 'off' });

test.describe('Cross-Dashboard Live Flow (Master + Owner + Technician)', () => {
  test.setTimeout(60_000);

  test('master creates shop -> owner logs in -> adds customer -> books appointment -> technician updates card -> owner sees it -> master suspends shop -> shop blocked', async ({
    browser,
  }) => {
    const masterContext = await browser.newContext({ serviceWorkers: 'block' });
    const ownerContext = await browser.newContext({ serviceWorkers: 'block' });
    const techContext = await browser.newContext({ serviceWorkers: 'block' });

    const masterPage = await masterContext.newPage();
    const ownerPage = await ownerContext.newPage();
    const techPage = await techContext.newPage();

    try {
      // 1. Master logs in and creates shop
      await masterPage.goto(`${MASTER_URL}/login`);
      await masterPage.getByLabel(/email/i).fill('admin@counterdesk.local');
      await masterPage.getByLabel(/password/i).fill(DEV_PASSWORD);
      await masterPage.getByRole('button', { name: /sign in|log in/i }).click();
      await expect(masterPage).not.toHaveURL(/\/login/, { timeout: 15_000 });

      const masterRefresh = await masterPage.evaluate(() =>
        window.sessionStorage.getItem('counterdesk_master_refresh_token'),
      );
      expect(masterRefresh).toBeTruthy();
      const masterTokenRes = await masterPage.request.post(`${API_URL}/admin/v1/auth/login`, {
        data: { email: 'admin@counterdesk.local', password: DEV_PASSWORD },
      });
      expect(masterTokenRes.status()).toBe(200);
      const masterToken = ((await masterTokenRes.json()) as { access_token: string }).access_token;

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
          country_code: '91',
          timezone: 'Asia/Kolkata',
          currency: 'INR',
        },
      });
      expect(createTenantRes.status()).toBe(201);
      const createdTenant = (await createTenantRes.json()) as { id: string; business_name: string };

      await masterPage.goto(`${MASTER_URL}/tenants`);
      await expect(masterPage.getByText(createdTenant.business_name)).toBeVisible({ timeout: 15_000 });

      // 2. Owner logs in via real /login?type=owner password form
      await ownerPage.goto(`${TENANT_URL}/login?type=owner`);
      await ownerPage.getByLabel(/Phone or email/i).fill('owner@srimobile.local');
      await ownerPage.getByLabel(/Password/i).fill(DEV_PASSWORD);
      await ownerPage.getByRole('button', { name: /^Sign in$/i }).click();
      await expect(ownerPage).not.toHaveURL(/\/login/, { timeout: 15_000 });

      const ownerRefresh = await ownerPage.evaluate(() =>
        window.sessionStorage.getItem('counterdesk_tenant_refresh_token'),
      );
      expect(ownerRefresh).toBeTruthy();
      const ownerTokenRes = await ownerPage.request.post(`${API_URL}/api/v1/auth/login`, {
        data: { identifier: 'owner@srimobile.local', password: DEV_PASSWORD },
      });
      expect(ownerTokenRes.status()).toBe(200);
      const ownerToken = ((await ownerTokenRes.json()) as { access_token: string }).access_token;

      // 3. Owner adds customer, books appointment, creates card assigned to technician
      const phone = `+9198${String(uniqueSuffix).slice(-8)}`;
      const custRes = await ownerPage.request.post(`${API_URL}/api/v1/customers`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
        data: { name: `E2E Customer ${uniqueSuffix}`, phone },
      });
      expect(custRes.status()).toBe(201);
      const customer = (await custRes.json()) as { id: string; name: string };

      await ownerPage.goto(`${TENANT_URL}/customers`);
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

      await ownerPage.goto(`${TENANT_URL}/cards`);
      await expect(ownerPage.getByText(card.number)).toBeVisible({ timeout: 15_000 });

      // 4. Technician logs in via /login?type=employee and updates card status to "ready"
      await techPage.goto(`${TENANT_URL}/login?type=employee`);
      await techPage.getByLabel(/Phone or email/i).fill('tech@srimobile.local');
      await techPage.getByLabel(/Password/i).fill(DEV_PASSWORD);
      await techPage.getByRole('button', { name: /^Sign in$/i }).click();
      await expect(techPage).not.toHaveURL(/\/login/, { timeout: 15_000 });

      const techRefresh = await techPage.evaluate(() =>
        window.sessionStorage.getItem('counterdesk_tenant_refresh_token'),
      );
      expect(techRefresh).toBeTruthy();
      const techTokenRes = await techPage.request.post(`${API_URL}/api/v1/auth/login`, {
        data: { identifier: 'tech@srimobile.local', password: DEV_PASSWORD },
      });
      expect(techTokenRes.status()).toBe(200);
      const techToken = ((await techTokenRes.json()) as { access_token: string }).access_token;

      const statusRes = await techPage.request.post(`${API_URL}/api/v1/cards/${card.id}/status`, {
        headers: { Authorization: `Bearer ${techToken}` },
        data: { status: 'ready' },
      });
      expect(statusRes.status()).toBe(200);

      // 5. Owner sees the updated status ("Ready for pickup")
      await ownerPage.reload();
      await expect(ownerPage.getByText('Ready for pickup').first()).toBeVisible({ timeout: 15_000 });

      // 6. Master suspends the created shop -> tenant writes are blocked (403)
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
