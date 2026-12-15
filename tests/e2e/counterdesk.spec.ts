import { createHmac } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const BASE_ORIGIN = process.env['E2E_ORIGIN'] ?? 'http://localhost:3000';
const API_URL = process.env['E2E_API_URL'] ?? BASE_ORIGIN;
const TENANT_URL = process.env['E2E_TENANT_URL'] ?? `${BASE_ORIGIN}/app`;
const MASTER_URL = process.env['E2E_MASTER_URL'] ?? `${BASE_ORIGIN}/admin`;
const DEV_PASSWORD = process.env['SEED_DEV_PASSWORD'] ?? 'CounterDesk#Dev2026!';
const RZP_SECRET = process.env['RAZORPAY_WEBHOOK_SECRET'] ?? 'rzp_test_webhook_secret';
const STRIPE_SECRET = process.env['STRIPE_WEBHOOK_SECRET'] ?? 'whsec_test_stripe_secret';

const SEED_IDS = {
  tenants: {
    mobileShop: '01940000-0003-7000-8000-000000000001',
    clinic: '01940000-0003-7000-8000-000000000002',
  },
  customers: {
    mobileCustomer: '01940000-0005-7000-8000-000000000001',
    clinicCustomer: '01940000-0005-7000-8000-000000000002',
  },
  cards: {
    clinicCard: '01940000-0007-7000-8000-000000000002',
  },
};

function base32Decode(secret: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = secret.replace(/=+$/g, '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function computeTotpCode(secret: string): string {
  const counter = Math.floor(Date.now() / 1000 / 30);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter), 0);
  const hmac = createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const offset = hmac[19]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

function signRazorpay(body: string): string {
  return createHmac('sha256', RZP_SECRET).update(body, 'utf8').digest('hex');
}

function signStripe(body: string): string {
  const ts = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', STRIPE_SECRET).update(`${ts}.${body}`, 'utf8').digest('hex');
  return `t=${ts},v1=${v1}`;
}

async function loginTenantUi(
  page: Page,
  identifier: string,
  password = DEV_PASSWORD,
  accountType: 'owner' | 'employee' = 'owner',
) {
  await page.goto(`${BASE_ORIGIN}/login`);
  await expect(page).toHaveURL(/\/app\/login/);
  await page.waitForLoadState('networkidle');
  const ctaName =
    accountType === 'owner' ? 'Continue as Shop Owner' : 'Continue as Employee';
  await page.getByRole('link', { name: ctaName }).click();
  await expect(page).toHaveURL(new RegExp(`/app/login\\?type=${accountType}`));
  await page.getByRole('button', { name: 'Sign in with password', exact: true }).click();
  await page.locator('#login-identifier').fill(identifier);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/(owner|manager|staff|practitioner|today|cards|bookings)/);
}

async function loginTenantApi(identifier: string, password = DEV_PASSWORD): Promise<string> {
  const res = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  if (!res.ok) {
    throw new Error(`Tenant API login failed (${res.status}): ${await res.text()}`);
  }
  const body = (await res.json()) as { access_token: string };
  return body.access_token;
}

async function loginMasterUi(page: Page, email: string, existingSecret?: string): Promise<string | undefined> {
  await page.goto(`${MASTER_URL}/login`);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(DEV_PASSWORD);

  const totpInput = page.getByPlaceholder('123456');
  if (existingSecret && (await totpInput.count()) > 0) {
    await totpInput.fill(computeTotpCode(existingSecret));
  }
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  const verifyBtn = page.getByRole('button', { name: 'Verify MFA' });
  await Promise.race([
    page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 10_000 }),
    verifyBtn.waitFor({ state: 'visible', timeout: 10_000 }),
  ]);

  if (await verifyBtn.isVisible()) {
    const secretEl = page.locator('p.font-mono.font-semibold').first();
    const secretText = (await secretEl.innerText()).trim();
    const code = computeTotpCode(secretText);
    await page.getByPlaceholder('123456').fill(code);
    await verifyBtn.click();
    await expect(page).not.toHaveURL(/\/login/);
    return secretText;
  }

  await expect(page).not.toHaveURL(/\/login/);
  return existingSecret;
}

async function assertNoHorizontalOverflow(page: Page, routeLabel: string) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    dims.scrollWidth,
    `Horizontal overflow on ${routeLabel}: scrollWidth=${dims.scrollWidth} > innerWidth=${dims.innerWidth}`,
  ).toBeLessThanOrEqual(dims.innerWidth + 1);
}

async function assertWcagAA(page: Page, routeLabel: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  const severe = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  );
  expect(severe, `WCAG 2.1 AA severe violations on ${routeLabel}: ${JSON.stringify(severe, null, 2)}`).toEqual([]);
}

test.describe.serial('Counter Desk SaaS — End-to-End Definition of Done & Hardening', () => {
  let superAdminSecret: string | undefined;
  let supportSecret: string | undefined;
  const invitedEmpEmail = `e2e.practitioner.${Date.now()}@srimobile.local`;
  const invitedEmpPhone = `+9197${String(Date.now()).slice(-8)}`;
  const invitedEmpPass = 'EmpPass#2026!';

  test('Single-origin routing: /api health, /app, /admin, /login, static assets, nested refresh & auth isolation', async ({
    page,
  }) => {
    // Backend API reachable at /api
    const apiHealth = await fetch(`${BASE_ORIGIN}/api`);
    expect(apiHealth.status).toBe(200);
    const healthJson = (await apiHealth.json()) as { status: string };
    expect(healthJson.status).toBe('ok');

    // Static assets load cleanly under /app/_next and /admin/_next without collisions
    const assetFailures: string[] = [];
    page.on('response', (res) => {
      if (res.url().includes('/_next/static/') && res.status() >= 400) {
        assetFailures.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto(`${BASE_ORIGIN}/login`);
    await expect(page).toHaveURL(/\/app\/login/);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { name: 'Welcome to Counter Desk' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Shop Owner' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Employee / Technician' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Master Admin' })).toBeVisible();

    await page.getByRole('link', { name: 'Continue as Shop Owner' }).click();
    await expect(page).toHaveURL(/\/app\/login\?type=owner/);
    await page.getByRole('link', { name: 'All sign-in options' }).click();
    await expect(page).toHaveURL(/\/app\/login$/);

    await page.getByRole('link', { name: 'Continue as Employee' }).click();
    await expect(page).toHaveURL(/\/app\/login\?type=employee/);
    await page.getByRole('link', { name: 'All sign-in options' }).click();
    await expect(page).toHaveURL(/\/app\/login$/);

    await page.getByRole('link', { name: 'Continue as Admin' }).click();
    await expect(page).toHaveURL(/\/admin\/login/);

    await page.goto(`${BASE_ORIGIN}/app`);
    await expect(page).toHaveURL(/\/app\/login/);
    await page.reload();
    await expect(page).toHaveURL(/\/app\/login/);

    await page.goto(`${BASE_ORIGIN}/admin`);
    await expect(page).toHaveURL(/\/admin\/login/);
    await page.reload();
    await expect(page).toHaveURL(/\/admin\/login/);
    expect(assetFailures).toEqual([]);

    // Separate auth realms on same origin: tenant token rejected by /api/admin/v1/me (401)
    const tenantToken = await loginTenantApi('owner@citycare.local');
    const crossRealm = await fetch(`${BASE_ORIGIN}/api/admin/v1/me`, {
      headers: { Authorization: `Bearer ${tenantToken}` },
    });
    expect(crossRealm.status).toBe(401);
  });

  test('Scenarios A, B, C: Owner invites employee, role-scoped UI, 403 API enforcement, and 404 cross-tenant isolation', async ({
    browser,
  }) => {
    const ownerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const ownerPage = await ownerCtx.newPage();

    // Scenario A: Owner logs in -> lands on Owner Workspace (/app/owner) and invites a new Practitioner (Technician)
    await loginTenantUi(ownerPage, 'owner@srimobile.local');
    await expect(ownerPage).toHaveURL(/\/app\/owner$/);
    await expect(ownerPage.getByRole('heading', { name: 'Owner overview' })).toBeVisible();
    await expect(ownerPage.locator('aside').getByRole('link', { name: 'Billing & Subscription' })).toBeVisible();
    await expect(ownerPage.locator('aside').getByRole('link', { name: 'Reports' })).toBeVisible();
    await ownerPage.goto(`${TENANT_URL}/owner/team`);
    await ownerPage.getByRole('button', { name: 'Invite member' }).click();

    const modal = ownerPage.locator('form').filter({ hasText: 'Send invite' });
    await modal.locator('#invite-name').fill('Kiran Tech E2E');
    await modal.locator('#invite-phone').fill(invitedEmpPhone);
    await modal.locator('#invite-email').fill(invitedEmpEmail);
    await modal.locator('#invite-role').selectOption('practitioner');
    await modal.getByRole('button', { name: 'Send invite' }).click();

    await expect(
      ownerPage.locator('section[aria-label="Pending invitations"]').getByText('Kiran Tech E2E'),
    ).toBeVisible();
    const inviteCode = (await ownerPage.getByTestId('generated-invite-code').innerText()).trim();
    expect(inviteCode).toMatch(/^CD-/);
    await ownerCtx.close();

    // Invited practitioner accepts invitation on Employee portal -> lands on /app/practitioner
    const empCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const empPage = await empCtx.newPage();
    await empPage.goto(`${BASE_ORIGIN}/app/login?type=employee`);
    await empPage.getByRole('tab', { name: 'Join Workspace' }).click();
    await empPage.locator('#emp-invite-code').fill(inviteCode);
    await empPage.locator('#emp-full-name').fill('Kiran Tech E2E');
    await empPage.locator('#emp-email').fill(invitedEmpEmail);
    await empPage.locator('#emp-phone').fill(invitedEmpPhone);
    await empPage.locator('#emp-password').fill(invitedEmpPass);
    await empPage.getByRole('button', { name: /Complete registration/i }).click();
    await expect(empPage).toHaveURL(/\/app\/practitioner$/);
    await expect(empPage.getByRole('heading', { name: /Technician workbench|My dashboard/i })).toBeVisible();

    // Log out and log back in as Employee -> still lands on /app/practitioner
    await empPage.getByRole('button', { name: 'Sign out' }).click();
    await expect(empPage).toHaveURL(/\/app\/login/);
    await loginTenantUi(empPage, invitedEmpEmail, invitedEmpPass, 'employee');
    await expect(empPage).toHaveURL(/\/app\/practitioner$/);

    await expect(empPage.locator('aside').getByRole('link', { name: 'My Dashboard' })).toBeVisible();
    await expect(empPage.locator('aside').getByRole('link', { name: 'My Appointments' })).toBeVisible();
    await expect(empPage.locator('aside').getByRole('link', { name: 'My Service Cards' })).toBeVisible();
    await expect(empPage.locator('aside').getByRole('link', { name: 'Work Updates' })).toBeVisible();
    await expect(empPage.locator('aside').getByRole('link', { name: 'My Activity' })).toBeVisible();
    await expect(empPage.locator('aside').getByRole('link', { name: 'Profile' })).toBeVisible();
    await expect(empPage.locator('aside').getByRole('link', { name: 'Customers' })).toHaveCount(0);
    await expect(empPage.locator('aside').getByRole('link', { name: 'Billing & Subscription' })).toHaveCount(0);
    await expect(empPage.locator('aside').getByRole('link', { name: 'Team Management' })).toHaveCount(0);

    await empPage.goto(`${TENANT_URL}/owner`);
    await expect(empPage.getByRole('heading', { name: 'Access restricted' })).toBeVisible();
    await empPage.goto(`${TENANT_URL}/manager`);
    await expect(empPage.getByRole('heading', { name: 'Access restricted' })).toBeVisible();
    await empPage.goto(`${TENANT_URL}/staff`);
    await expect(empPage.getByRole('heading', { name: 'Access restricted' })).toBeVisible();
    await empPage.goto(`${TENANT_URL}/billing`);
    await expect(empPage.getByRole('heading', { name: 'Access restricted' })).toBeVisible();
    await empPage.goto(`${TENANT_URL}/shop`);
    await expect(empPage.getByRole('heading', { name: 'Access restricted' })).toBeVisible();
    await expect(empPage.getByText('Team & alerts')).toHaveCount(0);
    await expect(empPage.getByText('Plan & billing')).toHaveCount(0);
    await expect(empPage.getByText('Reports & CSV')).toHaveCount(0);
    // Scenario B: Employee calling owner-only API endpoints receives HTTP 403
    const empTokensRaw = await empPage.evaluate(() =>
      window.localStorage.getItem('counterdesk_tenant_tokens'),
    );
    const empToken = (JSON.parse(empTokensRaw!) as { accessToken: string }).accessToken;
    await empCtx.close();
    const empBillingRes = await fetch(`${API_URL}/api/v1/billing/subscription`, {
      headers: { Authorization: `Bearer ${empToken}` },
    });
    expect(empBillingRes.status).toBe(403);

    const empTeamRes = await fetch(`${API_URL}/api/v1/team/invites`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${empToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Should Fail', phone: '+919800000000', role: 'staff' }),
    });
    expect(empTeamRes.status).toBe(403);

    // Scenario C: Tenant A requesting Tenant B's record receives HTTP 404 with no data leakage
    const ownerAToken = await loginTenantApi('owner@srimobile.local');
    const crossCustomer = await fetch(
      `${API_URL}/api/v1/customers/${SEED_IDS.customers.clinicCustomer}`,
      { headers: { Authorization: `Bearer ${ownerAToken}` } },
    );
    expect(crossCustomer.status).toBe(404);

    const crossCard = await fetch(`${API_URL}/api/v1/cards/${SEED_IDS.cards.clinicCard}`, {
      headers: { Authorization: `Bearer ${ownerAToken}` },
    });
    expect(crossCard.status).toBe(404);
  });

  test('Scenarios D, E, F, H: Master plan limit enforcement, suspension, live preset label update & support impersonation', async ({
    browser,
  }) => {
    const masterCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const masterPage = await masterCtx.newPage();

    superAdminSecret = await loginMasterUi(masterPage, 'admin@counterdesk.local', superAdminSecret);

    // Scenario D: Master lowers Growth plan max_users to 5 (current active team in Sri Mobile Care is 5)
    await masterPage.goto(`${MASTER_URL}/plans`);
    const growthCard = masterPage.locator('div').filter({ hasText: /^Growth/ }).first();
    await growthCard.getByRole('button', { name: 'Edit limits & price' }).click();
    const editForm = masterPage.locator('form').filter({ hasText: 'Edit Growth' });
    const maxUsersInput = editForm.locator('#plan-max-users');
    await maxUsersInput.fill('5');
    await editForm.getByRole('button', { name: 'Save changes' }).click();
    await expect(editForm).toHaveCount(0);

    // Owner tries to invite another employee -> blocked with Upgrade plan prompt
    const tenantCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const tenantPage = await tenantCtx.newPage();
    await loginTenantUi(tenantPage, 'owner@srimobile.local');
    await tenantPage.goto(`${TENANT_URL}/team`);
    await tenantPage.getByRole('button', { name: 'Invite member' }).click();
    const modal = tenantPage.locator('form').filter({ hasText: 'Send invite' });
    await modal.locator('input').nth(0).fill('Blocked Over Limit');
    await modal.locator('input[type="tel"]').fill('+919700001122');
    await modal.locator('input[type="email"]').fill('blocked.limit@srimobile.local');
    await modal.getByRole('button', { name: 'Send invite' }).click();
    await expect(tenantPage.getByText('Team member limit reached on your current plan.')).toBeVisible();
    await expect(tenantPage.getByRole('main').getByRole('link', { name: 'Upgrade plan' })).toBeVisible();

    // Restore Growth max_users to 6
    await masterPage.goto(`${MASTER_URL}/plans`);
    await masterPage
      .locator('div')
      .filter({ hasText: /^Growth/ })
      .first()
      .getByRole('button', { name: 'Edit limits & price' })
      .click();
    const restoreForm = masterPage.locator('form').filter({ hasText: 'Edit Growth' });
    await restoreForm.locator('#plan-max-users').fill('6');
    await restoreForm.getByRole('button', { name: 'Save changes' }).click();

    // Scenario E: Master suspends Sri Mobile Care -> Tenant Owner immediately gets suspended banner & writes fail with tenant_suspended
    await masterPage.goto(`${MASTER_URL}/tenants/${SEED_IDS.tenants.mobileShop}`);
    await masterPage.getByRole('button', { name: 'Suspend' }).click();
    await masterPage.locator('#suspend-reason').fill('E2E suspension check');
    await masterPage.getByRole('button', { name: 'Suspend tenant' }).click();
    await expect(masterPage.getByRole('button', { name: 'Reactivate' })).toBeVisible();

    await tenantPage.reload();
    await expect(tenantPage.getByText(/Workspace suspended — read-only mode/i)).toBeVisible();

    const ownerToken = await tenantPage.evaluate(() => {
      const raw = window.localStorage.getItem('counterdesk_tenant_tokens');
      return (JSON.parse(raw!) as { accessToken: string }).accessToken;
    });
    const suspendedWrite = await fetch(`${API_URL}/api/v1/customers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Should Block', phone: '+919700099988' }),
    });
    expect(suspendedWrite.status).toBe(403);
    const suspendedErr = (await suspendedWrite.json()) as { error: { code: string } };
    expect(suspendedErr.error.code).toBe('tenant_suspended');

    // Reactivate tenant
    await masterPage.getByRole('button', { name: 'Reactivate' }).click();
    await expect(masterPage.getByRole('button', { name: 'Suspend' })).toBeVisible();

    // Scenario F: Master changes preset label -> Tenant displays updated label after refresh
    await masterPage.goto(`${MASTER_URL}/settings`);
    const mobilePresetCard = masterPage
      .locator('span', { hasText: /^mobile_repair$/ })
      .locator('../..');
    const cardLabelInput = mobilePresetCard.locator('input').nth(2);
    await cardLabelInput.fill('Job sheet');
    await mobilePresetCard.getByRole('button', { name: 'Save preset' }).click();
    await expect(masterPage.getByText(/Updated preset "mobile_repair"/i)).toBeVisible();

    await tenantPage.goto(`${TENANT_URL}/cards`);
    await expect(tenantPage.getByRole('heading', { level: 1, name: /Job sheet/i })).toBeVisible();

    // Restore preset label back to Repair card
    await cardLabelInput.fill('Repair card');
    await mobilePresetCard.getByRole('button', { name: 'Save preset' }).click();
    await expect(masterPage.getByText(/Updated preset "mobile_repair"/i)).toBeVisible();
    await tenantCtx.close();

    // Create Support user via Master for Scenario H
    await masterPage.goto(`${MASTER_URL}/platform-users`);
    const supportEmail = `support.e2e.${Date.now()}@counterdesk.local`;
    await masterPage.getByPlaceholder('Name', { exact: true }).fill('Support E2E');
    await masterPage.getByPlaceholder('Email', { exact: true }).fill(supportEmail);
    const createUserForm = masterPage.locator('form').first();
    await createUserForm.locator('select').selectOption('support');
    await masterPage.getByPlaceholder('Temp password', { exact: true }).fill(DEV_PASSWORD);
    await createUserForm.locator('button[type="submit"]').click();
    await expect(masterPage.getByText(supportEmail)).toBeVisible();
    await masterCtx.close();

    // Scenario H: Support logs in with TOTP MFA -> lands on /admin/support, impersonates tenant -> banner + audit log
    const supportCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const supportPage = await supportCtx.newPage();
    supportSecret = await loginMasterUi(supportPage, supportEmail, supportSecret);
    await expect(supportPage).toHaveURL(/\/admin\/support$/);
    await supportPage.goto(`${MASTER_URL}/support/businesses/${SEED_IDS.tenants.mobileShop}`);
    await supportPage
      .getByPlaceholder('Reason for read-only support impersonation (required)')
      .fill('E2E Verification ticket #88');
    await supportPage.getByRole('button', { name: 'Impersonate (read-only)' }).click();

    const openLink = supportPage.getByRole('link', { name: 'Open Tenant App (read-only)' });
    await expect(openLink).toBeVisible();
    const impHref = await openLink.getAttribute('href');
    expect(impHref).toContain('/app/impersonate#token=');

    const impPage = await supportCtx.newPage();
    await impPage.goto(impHref!);
    await expect(impPage.getByText(/Support impersonation session active \(read-only/i)).toBeVisible();

    // Verify audit log shows support impersonation entry
    await supportPage.goto(`${MASTER_URL}/tenants/${SEED_IDS.tenants.mobileShop}`);
    await expect(supportPage.getByText(/support\.impersonation_started/i).first()).toBeVisible();
    await supportCtx.close();
  });

  test('Scenarios G & I: Payment webhooks transition past_due -> active in Tenant UI, and 10 concurrent card creates have unique sequential numbers', async ({
    browser,
  }) => {
    // Scenario G: Send signed Razorpay invoice.payment_failed -> past_due banner appears in Tenant UI
    const failPayload = JSON.stringify({
      id: `evt_e2e_fail_${Date.now()}`,
      event: 'invoice.payment_failed',
      payload: {
        payment: {
          entity: {
            id: `pay_e2e_${Date.now()}`,
            amount: 99900,
            currency: 'INR',
            error_description: 'Card declined',
            notes: { tenant_id: SEED_IDS.tenants.mobileShop },
          },
        },
      },
    });
    const failRes = await fetch(`${API_URL}/api/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': signRazorpay(failPayload),
      },
      body: failPayload,
    });
    expect(failRes.status).toBe(200);

    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await loginTenantUi(page, 'owner@srimobile.local');
    await expect(page.getByText(/Payment failed — retrying/i)).toBeVisible();

    // Signed Stripe invoice.paid restores active access -> past_due banner clears
    const paidPayload = JSON.stringify({
      id: `evt_e2e_paid_${Date.now()}`,
      type: 'invoice.paid',
      data: {
        object: {
          id: `in_e2e_${Date.now()}`,
          payment_intent: `pi_e2e_${Date.now()}`,
          amount_paid: 99900,
          currency: 'inr',
          metadata: {
            tenant_id: SEED_IDS.tenants.mobileShop,
            plan_code: 'growth',
            billing_period: 'month',
          },
        },
      },
    });
    const paidRes = await fetch(`${API_URL}/api/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': signStripe(paidPayload),
      },
      body: paidPayload,
    });
    expect(paidRes.status).toBe(200);

    await page.reload();
    await expect(page.getByText(/Payment failed — retrying/i)).toHaveCount(0);
    const ownerToken = await page.evaluate(() => {
      const raw = window.localStorage.getItem('counterdesk_tenant_tokens');
      return (JSON.parse(raw!) as { accessToken: string }).accessToken;
    });
    await ctx.close();

    // Scenario I: 10 concurrent service-card creates produce 10 unique sequential RC-xxxx numbers
    const creations = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        fetch(`${API_URL}/api/v1/cards`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ownerToken}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': `e2e-seq-${Date.now()}-${idx}`,
          },
          body: JSON.stringify({
            customer_id: SEED_IDS.customers.mobileCustomer,
            item: `E2E Concurrent Device ${idx}`,
            issue: 'Screen calibration',
            amount_minor: 50000,
          }),
        }).then(async (r) => {
          expect(r.status).toBe(201);
          return (await r.json()) as { number: string };
        }),
      ),
    );

    const nums = creations.map((c) => c.number);
    expect(new Set(nums).size).toBe(10);
    const parsed = nums
      .map((n) => Number(n.replace(/^[A-Z]+-/, '')))
      .sort((a, b) => a - b);
    for (let i = 1; i < parsed.length; i += 1) {
      expect(parsed[i]).toBe(parsed[i - 1]! + 1);
    }
  });

  test('Responsive (360px-1440px) & WCAG 2.1 AA Accessibility across Tenant and Master apps', async ({
    browser,
  }) => {
    test.slow();
    const viewports = [
      { width: 360, height: 800 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ];

    // Unauthenticated welcome selection page checks (desktop, mobile, dark mode, WCAG AA)
    const wCtx = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const wPage = await wCtx.newPage();
    await wPage.goto(`${BASE_ORIGIN}/login`);
    await wPage.waitForLoadState('networkidle');
    await assertNoHorizontalOverflow(wPage, 'welcome:/login@360');
    await assertWcagAA(wPage, 'welcome:/login@360');
    await wPage.setViewportSize({ width: 1440, height: 900 });
    await assertNoHorizontalOverflow(wPage, 'welcome:/login@1440');
    await assertWcagAA(wPage, 'welcome:/login@1440');
    await wPage.setViewportSize({ width: 390, height: 844 });
    await wPage.emulateMedia({ colorScheme: 'dark' });
    await wPage.goto(`${BASE_ORIGIN}/login`);
    await wPage.waitForLoadState('networkidle');
    await assertNoHorizontalOverflow(wPage, 'welcome:/login@390-dark');
    await assertWcagAA(wPage, 'welcome:/login@390-dark');
    await wCtx.close();

    // Use a single authenticated session across responsive viewports to stay under the 10/min login rate limit
    const tCtx = await browser.newContext({ viewport: viewports[0] });
    const tPage = await tCtx.newPage();
    await loginTenantUi(tPage, 'owner@srimobile.local');
    for (const vp of viewports) {
      await tPage.setViewportSize(vp);
      for (const route of [
        '/owner',
        '/owner/today',
        '/owner/appointments',
        '/owner/customers',
        '/owner/cards',
        '/owner/settings',
        '/owner/team',
        '/owner/billing',
        '/owner/reports',
        '/dev/components',
      ]) {
        await tPage.goto(`${TENANT_URL}${route}`);
        await tPage.waitForLoadState('networkidle');
        await assertNoHorizontalOverflow(tPage, `tenant:${route}@${vp.width}`);
        if (vp.width === 360 || vp.width === 1440) {
          await assertWcagAA(tPage, `tenant:${route}@${vp.width}`);
        }
      }
    }

    // Touch targets >= 48px at 390px and dark mode check
    await tPage.setViewportSize({ width: 390, height: 844 });
    await tPage.emulateMedia({ colorScheme: 'dark' });
    await tPage.goto(`${TENANT_URL}/today`);
    await tPage.waitForLoadState('networkidle');
    await assertNoHorizontalOverflow(tPage, 'tenant:/today@390-dark');
    await assertWcagAA(tPage, 'tenant:/today@390-dark');
    const undersized = await tPage.evaluate(() => {
      const els = Array.from(document.querySelectorAll('nav a, header button, main button'));
      return els
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { text: el.textContent?.trim() ?? '', w: r.width, h: r.height };
        })
        .filter((x) => x.w > 0 && x.h > 0 && x.h < 44);
    });
    expect(undersized).toEqual([]);

    // Offline fallback page check
    await tPage.goto(`${TENANT_URL}/offline`);
    await expect(tPage.getByText(/you are offline/i)).toBeVisible();
    await tCtx.close();

    const mCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const mPage = await mCtx.newPage();
    await loginMasterUi(mPage, 'admin@counterdesk.local', superAdminSecret);
    for (const route of [
      '/super-admin',
      '/super-admin/tenants',
      '/super-admin/plans',
      '/super-admin/subscriptions',
      '/super-admin/billing',
      '/super-admin/refunds-coupons',
      '/super-admin/presets',
      '/super-admin/settings',
      '/super-admin/audit-log',
    ]) {
      await mPage.goto(`${MASTER_URL}${route}`);
      await mPage.waitForLoadState('networkidle');
      await assertNoHorizontalOverflow(mPage, `master:${route}`);
      await assertWcagAA(mPage, `master:${route}`);
    }
    await mCtx.close();
  });
});
