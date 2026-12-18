import { expect, test } from '@playwright/test';

const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:4000';
const TENANT_URL = process.env['E2E_TENANT_URL'] ?? 'http://localhost:3001';
const MASTER_URL = process.env['E2E_MASTER_URL'] ?? 'http://localhost:3002';
const DEV_PASSWORD = process.env['SEED_DEV_PASSWORD'] ?? 'CounterDesk#Dev2026!';

test.use({ trace: 'off' });

test.describe('Auth, Role Redirects, Realm Isolation & Logout', () => {
  test.setTimeout(60_000);

  test('owner login -> full nav -> logged-in /login redirect -> logout revokes refresh token', async ({
    browser,
  }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();

    try {
      await page.goto(`${TENANT_URL}/login`, { timeout: 20_000 });
      await page.getByLabel(/email or phone/i).fill('owner@srimobile.local');
      await page.getByLabel(/password/i).fill(DEV_PASSWORD);
      await page.getByRole('button', { name: /^sign in$/i }).click();

      await expect(page).toHaveURL(/\/today/, { timeout: 20_000 });

      const nav = page.getByLabel('Primary navigation');
      await expect(nav.getByRole('link', { name: 'Today' })).toBeVisible({ timeout: 10_000 });
      await expect(nav.getByRole('link', { name: 'Appointments' })).toBeVisible();
      await expect(nav.getByRole('link', { name: 'Cards' })).toBeVisible();
      await expect(nav.getByRole('link', { name: 'Customers' })).toBeVisible();
      await expect(nav.getByRole('link', { name: 'More' })).toBeVisible();

      // Verify zero tokens in localStorage
      const lsToken = await page.evaluate(() =>
        window.localStorage.getItem('counterdesk_tenant_tokens'),
      );
      expect(lsToken).toBeNull();

      const refreshBeforeLogout = await page.evaluate(() =>
        window.sessionStorage.getItem('counterdesk_tenant_refresh_token'),
      );
      expect(refreshBeforeLogout).toBeTruthy();

      // Logged-in user visiting /login redirects back to /today
      await page.goto(`${TENANT_URL}/login`, { timeout: 15_000 });
      await expect(page).toHaveURL(/\/today/, { timeout: 15_000 });

      // Logout clears everything and revokes refresh token server-side
      await page.getByRole('button', { name: /sign out/i }).click();
      await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });

      const refreshAfterLogout = await page.evaluate(() =>
        window.sessionStorage.getItem('counterdesk_tenant_refresh_token'),
      );
      expect(refreshAfterLogout).toBeNull();

      // Old refresh token must be rejected server-side
      const reuseRes = await page.request.post(`${API_URL}/api/v1/auth/refresh`, {
        data: { refresh_token: refreshBeforeLogout },
      });
      expect(reuseRes.status()).toBe(401);

      // Logged out visiting protected route redirects to /login?next=
      await page.goto(`${TENANT_URL}/cards`, { timeout: 15_000 });
      await expect(page).toHaveURL(/\/login\?next=%2Fcards/, { timeout: 15_000 });
    } finally {
      await page.close().catch(() => undefined);
      await context.close().catch(() => undefined);
    }
  });

  test('employee login -> limited nav -> No access on forbidden /shop route', async ({
    browser,
  }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();

    try {
      await page.goto(`${TENANT_URL}/login`, { timeout: 20_000 });
      await page.getByLabel(/email or phone/i).fill('tech@srimobile.local');
      await page.getByLabel(/password/i).fill(DEV_PASSWORD);
      await page.getByRole('button', { name: /^sign in$/i }).click();

      await expect(page).toHaveURL(/\/today/, { timeout: 20_000 });

      const nav = page.getByLabel('Primary navigation');
      await expect(nav.getByRole('link', { name: 'Today' })).toBeVisible({ timeout: 10_000 });
      await expect(nav.getByRole('link', { name: 'Appointments' })).toBeVisible();
      await expect(nav.getByRole('link', { name: 'Cards' })).toBeVisible();
      await expect(nav.getByRole('link', { name: 'Customers' })).toBeVisible();
      await expect(nav.getByRole('link', { name: 'More' })).toHaveCount(0);

      // Visiting forbidden /shop route shows clear "No access" screen and does not crash
      await page.goto(`${TENANT_URL}/shop`, { timeout: 20_000 });
      await expect(page.getByRole('heading', { name: /no access/i })).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('link', { name: /go to today/i })).toBeVisible();
    } finally {
      await page.close().catch(() => undefined);
      await context.close().catch(() => undefined);
    }
  });

  test('master login -> /tenants, cross-realm rejection, and master logout', async ({
    browser,
  }) => {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();

    try {
      // 1. Shop credentials rejected on master /login
      await page.goto(`${MASTER_URL}/login`, { timeout: 20_000 });
      await page.getByLabel(/staff email/i).fill('owner@srimobile.local');
      await page.getByLabel(/password/i).fill(DEV_PASSWORD);
      await page.getByRole('button', { name: /^sign in$/i }).click();
      await expect(page.getByText(/incorrect email or password/i)).toBeVisible({
        timeout: 15_000,
      });

      // 2. Master credentials rejected on shop /login
      await page.goto(`${TENANT_URL}/login`, { timeout: 20_000 });
      await page.getByLabel(/email or phone/i).fill('admin@counterdesk.local');
      await page.getByLabel(/password/i).fill(DEV_PASSWORD);
      await page.getByRole('button', { name: /^sign in$/i }).click();
      await expect(page.getByText(/incorrect email\/phone or password/i)).toBeVisible({
        timeout: 15_000,
      });

      // 3. Valid master login -> /tenants
      await page.goto(`${MASTER_URL}/login`, { timeout: 20_000 });
      await page.getByLabel(/staff email/i).fill('admin@counterdesk.local');
      await page.getByLabel(/password/i).fill(DEV_PASSWORD);
      await page.getByRole('button', { name: /^sign in$/i }).click();
      await expect(page).toHaveURL(/\/tenants/, { timeout: 20_000 });

      const lsMasterToken = await page.evaluate(() =>
        window.localStorage.getItem('counterdesk_master_tokens'),
      );
      expect(lsMasterToken).toBeNull();

      // Master logout
      await page.getByRole('button', { name: /sign out/i }).click();
      await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
    } finally {
      await page.close().catch(() => undefined);
      await context.close().catch(() => undefined);
    }
  });
});
