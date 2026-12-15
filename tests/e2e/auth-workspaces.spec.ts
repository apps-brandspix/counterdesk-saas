import { createHmac } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const BASE_ORIGIN = process.env['E2E_ORIGIN'] ?? 'http://localhost:3000';
const TENANT_URL = process.env['E2E_TENANT_URL'] ?? `${BASE_ORIGIN}/app`;
const MASTER_URL = process.env['E2E_MASTER_URL'] ?? `${BASE_ORIGIN}/admin`;
const DEV_PASSWORD = process.env['SEED_DEV_PASSWORD'] ?? 'CounterDesk#Dev2026!';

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

async function signInPasswordPortal(
  page: Page,
  portal: 'owner' | 'employee',
  identifier: string,
  password: string,
) {
  await page.goto(`${TENANT_URL}/login?type=${portal}`);
  await page.getByRole('button', { name: 'Sign in with password', exact: true }).click();
  await page.locator('#login-identifier').fill(identifier);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

async function acceptInviteUi(
  page: Page,
  params: {
    inviteCode: string;
    name: string;
    email: string;
    phone?: string;
    password: string;
  },
) {
  await page.goto(`${TENANT_URL}/login?type=employee`);
  await page.getByRole('tab', { name: 'Join Workspace' }).click();
  await page.locator('#emp-invite-code').fill(params.inviteCode);
  await page.getByRole('button', { name: 'Verify code' }).click();
  await expect(page.getByText(/Role:/i)).toBeVisible();
  await page.locator('#emp-full-name').fill(params.name);
  await page.locator('#emp-email').fill(params.email);
  if (params.phone) {
    await page.locator('#emp-phone').fill(params.phone);
  }
  await page.locator('#emp-password').fill(params.password);
  await page.getByRole('button', { name: /Complete registration/i }).click();
}

async function loginMasterUi(page: Page, email: string, password = DEV_PASSWORD) {
  await page.goto(`${MASTER_URL}/login`);
  await page.locator('#master-email').fill(email);
  await page.locator('#master-password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  const verifyBtn = page.getByRole('button', { name: 'Verify MFA' });
  await Promise.race([
    page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 10_000 }),
    verifyBtn.waitFor({ state: 'visible', timeout: 10_000 }),
  ]);

  if (await verifyBtn.isVisible()) {
    const secretEl = page.locator('p.font-mono.font-semibold').first();
    const secretText = (await secretEl.innerText()).trim();
    await page.locator('#master-totp-verify').fill(computeTotpCode(secretText));
    await verifyBtn.click();
    await expect(page).not.toHaveURL(/\/login/);
    return secretText;
  }

  return undefined;
}

test.describe.serial('Counter Desk — Complete Auth, Workspace Creation, Invitations & Role Dashboards', () => {
  const ts = Date.now();
  const ownerEmail = `owner.ws.${ts}@counterdesk.test`;
  const ownerPhone = `+9195${String(ts).slice(-8)}`;
  const ownerPass = 'OwnerPass#2026!';

  const mgrEmail = `mgr.ws.${ts}@counterdesk.test`;
  const mgrPass = 'MgrPass#2026!';

  const staffEmail = `staff.ws.${ts}@counterdesk.test`;
  const staffPass = 'StaffPass#2026!';

  const pracEmail = `prac.ws.${ts}@counterdesk.test`;
  const pracPass = 'PracPass#2026!';

  let mgrInviteCode = '';
  let staffInviteCode = '';
  let pracInviteCode = '';
  let revokedInviteCode = '';
  let ownerAccessToken = '';

  test('Test 1: Shop Owner creates a new workspace, logs out, and logs back into Owner Workspace', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();

    // Welcome page shows 3 distinct options
    await page.goto(`${BASE_ORIGIN}/login`);
    await expect(page).toHaveURL(/\/app\/login/);
    await expect(page.getByRole('heading', { name: 'Shop Owner' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Employee / Technician' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Master Admin' })).toBeVisible();

    // Open Shop Owner -> Create Workspace tab
    await page.getByRole('link', { name: 'Continue as Shop Owner' }).click();
    await expect(page).toHaveURL(/\/app\/login\?type=owner/);
    await page.getByRole('tab', { name: 'Create Workspace' }).click();
    await expect(page.getByRole('heading', { name: 'Create New Workspace' })).toBeVisible();

    await page.locator('#setup-biz-name').fill(`Apex Care ${ts}`);
    await page.getByRole('button', { name: /Clinic \/ Hospital/i }).click();
    await page.locator('#setup-owner-name').fill('Anand Owner');
    await page.locator('#setup-phone').fill(ownerPhone);
    await page.locator('#setup-email').fill(ownerEmail);
    await page.locator('#setup-password').fill(ownerPass);
    await page.locator('#setup-address').fill('MG Road, Bengaluru');
    await page.getByRole('button', { name: 'Create workspace' }).click();

    await expect(page).toHaveURL(/\/app\/owner$/);
    await expect(page.getByRole('heading', { name: 'Owner overview' })).toBeVisible();
    await expect(page.getByText(`Apex Care ${ts}`).first()).toBeVisible();

    // Session refresh keeps Owner on Owner Workspace
    await page.reload();
    await expect(page).toHaveURL(/\/app\/owner$/);
    await expect(page.getByRole('heading', { name: 'Owner overview' })).toBeVisible();

    // Log out and log back in as Shop Owner
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/app\/login/);

    await signInPasswordPortal(page, 'owner', ownerEmail, ownerPass);
    await expect(page).toHaveURL(/\/app\/owner$/);
    await expect(page.getByRole('heading', { name: 'Owner overview' })).toBeVisible();

    ownerAccessToken = await page.evaluate(() => {
      const raw = window.localStorage.getItem('counterdesk_tenant_tokens');
      return (JSON.parse(raw!) as { accessToken: string }).accessToken;
    });

    // Generate invitations for Manager, Staff, Practitioner, plus one to revoke
    await page.goto(`${TENANT_URL}/owner/team`);
    const inviteCases: Array<{
      name: string;
      email: string;
      role: 'manager' | 'staff' | 'practitioner';
    }> = [
      { name: 'Maya Manager', email: mgrEmail, role: 'manager' },
      { name: 'Sam Staff', email: staffEmail, role: 'staff' },
      { name: 'Dr. Priya Prac', email: pracEmail, role: 'practitioner' },
      { name: 'Revoke Candidate', email: `revoke.${ts}@counterdesk.test`, role: 'staff' },
    ];

    const codes: string[] = [];
    for (const c of inviteCases) {
      await page.getByRole('button', { name: 'Invite member' }).click();
      const form = page.locator('form').filter({ hasText: 'Send invite' });
      await form.locator('#invite-name').fill(c.name);
      await form.locator('#invite-email').fill(c.email);
      await form.locator('#invite-role').selectOption(c.role);
      await form.getByRole('button', { name: 'Send invite' }).click();
      await expect(page.getByTestId('generated-invite-code')).toBeVisible();
      const code = (await page.getByTestId('generated-invite-code').innerText()).trim();
      codes.push(code);
    }

    mgrInviteCode = codes[0]!;
    staffInviteCode = codes[1]!;
    pracInviteCode = codes[2]!;
    revokedInviteCode = codes[3]!;

    // Revoke unused invitation in Pending Invitations section
    const pendingSection = page.locator('section[aria-label="Pending invitations"]');
    await expect(pendingSection.getByText('Revoke Candidate')).toBeVisible();
    await pendingSection
      .locator('li')
      .filter({ hasText: 'Revoke Candidate' })
      .getByRole('button', { name: 'Revoke' })
      .click();
    await page.getByRole('dialog').getByRole('button', { name: 'Revoke invite' }).click();
    await expect(pendingSection.getByText('Revoke Candidate')).toHaveCount(0);

    await ctx.close();
  });

  test('Tests 2, 3, 4 & 7: Manager, Staff, and Practitioner accept invitations, open role workspaces, persist sessions, and enforce RBAC', async ({
    browser,
  }) => {
    // Wait briefly so per-minute login rate limiter does not trip when testing multiple roles sequentially
    // (acceptInvitation + 1 login per role = only 3 /auth/login calls here)

    // --- Test 2: Manager ---
    const mgrCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const mgrPage = await mgrCtx.newPage();
    await acceptInviteUi(mgrPage, {
      inviteCode: mgrInviteCode,
      name: 'Maya Manager',
      email: mgrEmail,
      password: mgrPass,
    });
    await expect(mgrPage).toHaveURL(/\/app\/manager$/);
    await expect(mgrPage.getByRole('heading', { name: 'Operations overview' })).toBeVisible();
    await expect(mgrPage.locator('aside').getByRole('link', { name: 'Billing & Subscription' })).toHaveCount(0);

    // Reload stays on Manager Workspace
    await mgrPage.reload();
    await expect(mgrPage).toHaveURL(/\/app\/manager$/);

    // Manager cannot access Owner-only URL or Billing API
    await mgrPage.goto(`${TENANT_URL}/owner`);
    await expect(mgrPage.getByRole('heading', { name: 'Access restricted' })).toBeVisible();
    await mgrPage.goto(`${TENANT_URL}/billing`);
    await expect(mgrPage.getByRole('heading', { name: 'Access restricted' })).toBeVisible();

    const mgrToken = await mgrPage.evaluate(() => {
      const raw = window.localStorage.getItem('counterdesk_tenant_tokens');
      return (JSON.parse(raw!) as { accessToken: string }).accessToken;
    });
    const mgrBillingRes = await fetch(`${BASE_ORIGIN}/api/v1/billing/subscription`, {
      headers: { Authorization: `Bearer ${mgrToken}` },
    });
    expect(mgrBillingRes.status).toBe(403);

    // Logout & log back in -> Manager Workspace
    await mgrPage.goto(`${TENANT_URL}/manager`);
    await mgrPage.getByRole('button', { name: 'Sign out' }).click();
    await signInPasswordPortal(mgrPage, 'employee', mgrEmail, mgrPass);
    await expect(mgrPage).toHaveURL(/\/app\/manager$/);
    await mgrCtx.close();

    // --- Test 3: Staff ---
    const staffCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const staffPage = await staffCtx.newPage();
    await acceptInviteUi(staffPage, {
      inviteCode: staffInviteCode,
      name: 'Sam Staff',
      email: staffEmail,
      password: staffPass,
    });
    await expect(staffPage).toHaveURL(/\/app\/staff$/);
    await expect(staffPage.getByRole('heading', { name: 'Front-desk workbench' })).toBeVisible();
    await expect(staffPage.locator('aside').getByRole('link', { name: 'Customers' })).toBeVisible();
    await expect(staffPage.locator('aside').getByRole('link', { name: 'Team Management' })).toHaveCount(0);
    await expect(staffPage.locator('aside').getByRole('link', { name: 'Billing & Subscription' })).toHaveCount(0);

    await staffPage.reload();
    await expect(staffPage).toHaveURL(/\/app\/staff$/);

    await staffPage.getByRole('button', { name: 'Sign out' }).click();
    await signInPasswordPortal(staffPage, 'employee', staffEmail, staffPass);
    await expect(staffPage).toHaveURL(/\/app\/staff$/);
    await staffCtx.close();

    // --- Test 4: Practitioner ---
    const pracCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pracPage = await pracCtx.newPage();
    await acceptInviteUi(pracPage, {
      inviteCode: pracInviteCode,
      name: 'Dr. Priya Prac',
      email: pracEmail,
      password: pracPass,
    });
    await expect(pracPage).toHaveURL(/\/app\/practitioner$/);
    await expect(pracPage.getByRole('heading', { name: /workbench/i })).toBeVisible();
    await expect(pracPage.locator('aside').getByRole('link', { name: 'My Appointments' })).toBeVisible();
    await expect(pracPage.locator('aside').getByRole('link', { name: 'My Service Cards' })).toBeVisible();
    await expect(pracPage.locator('aside').getByRole('link', { name: 'Customers' })).toHaveCount(0);
    await expect(pracPage.locator('aside').getByRole('link', { name: 'Billing & Subscription' })).toHaveCount(0);

    // Practitioner cannot access Manager/Owner/Staff workspaces
    await pracPage.goto(`${TENANT_URL}/owner`);
    await expect(pracPage.getByRole('heading', { name: 'Access restricted' })).toBeVisible();
    await pracPage.goto(`${TENANT_URL}/manager`);
    await expect(pracPage.getByRole('heading', { name: 'Access restricted' })).toBeVisible();
    await pracPage.goto(`${TENANT_URL}/staff`);
    await expect(pracPage.getByRole('heading', { name: 'Access restricted' })).toBeVisible();

    await pracPage.goto(`${TENANT_URL}/practitioner`);
    await pracPage.reload();
    await expect(pracPage).toHaveURL(/\/app\/practitioner$/);

    await pracPage.getByRole('button', { name: 'Sign out' }).click();
    await signInPasswordPortal(pracPage, 'employee', pracEmail, pracPass);
    await expect(pracPage).toHaveURL(/\/app\/practitioner$/);

    // Revoked invitation code cannot be used
    await pracPage.goto(`${TENANT_URL}/login?type=employee`);
    await pracPage.getByRole('tab', { name: 'Join Workspace' }).click();
    await pracPage.locator('#emp-invite-code').fill(revokedInviteCode);
    await pracPage.getByRole('button', { name: 'Verify code' }).click();
    await expect(pracPage.getByText(/invalid, expired, or has already been used/i)).toBeVisible();

    await pracCtx.close();
  });

  test('Tests 5 & 6: Master Admin mandatory TOTP MFA workspaces and cross-realm / wrong-portal security', async ({
    browser,
  }) => {
    // Test 6: Wrong portal attempts rejected (employee on owner portal; owner on employee portal)
    const secCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const secPage = await secCtx.newPage();

    await signInPasswordPortal(secPage, 'owner', staffEmail, staffPass);
    await expect(secPage.getByText(/belongs to an employee role/i)).toBeVisible();

    await signInPasswordPortal(secPage, 'employee', ownerEmail, ownerPass);
    await expect(secPage.getByText(/Shop Owner account/i)).toBeVisible();

    // Test 6: Tenant token rejected by /api/admin/v1/me (401)
    const crossRealm1 = await fetch(`${BASE_ORIGIN}/api/admin/v1/me`, {
      headers: { Authorization: `Bearer ${ownerAccessToken}` },
    });
    expect(crossRealm1.status).toBe(401);
    await secCtx.close();

    // Test 5: Master Admin login + mandatory MFA -> Super Admin Workspace, create Finance user -> Finance Workspace
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const adminPage = await adminCtx.newPage();
    await loginMasterUi(adminPage, 'admin@counterdesk.local');
    await expect(adminPage).toHaveURL(/\/admin\/super-admin$/);
    await expect(adminPage.getByRole('heading', { name: 'Platform overview' })).toBeVisible();

    const masterToken = await adminPage.evaluate(() => {
      const raw = window.localStorage.getItem('counterdesk_master_tokens');
      return (JSON.parse(raw!) as { accessToken: string }).accessToken;
    });

    // Test 6: Master token rejected by Tenant endpoint /api/v1/me (401)
    const crossRealm2 = await fetch(`${BASE_ORIGIN}/api/v1/me`, {
      headers: { Authorization: `Bearer ${masterToken}` },
    });
    expect(crossRealm2.status).toBe(401);

    // Create Finance user and verify Finance Workspace
    const financeEmail = `finance.e2e.${ts}@counterdesk.local`;
    await adminPage.goto(`${MASTER_URL}/super-admin/platform-users`);
    await adminPage.getByPlaceholder('Name', { exact: true }).fill('Finance E2E');
    await adminPage.getByPlaceholder('Email', { exact: true }).fill(financeEmail);
    const userForm = adminPage.locator('form').first();
    await userForm.locator('select').selectOption('finance');
    await adminPage.getByPlaceholder('Temp password', { exact: true }).fill(DEV_PASSWORD);
    await userForm.locator('button[type="submit"]').click();
    await expect(adminPage.getByText(financeEmail)).toBeVisible();
    await adminCtx.close();

    const finCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const finPage = await finCtx.newPage();
    await loginMasterUi(finPage, financeEmail);
    await expect(finPage).toHaveURL(/\/admin\/finance$/);
    await expect(finPage.getByRole('heading', { name: 'Finance overview' })).toBeVisible();

    // Finance user cannot access Super Admin workspace
    await finPage.goto(`${MASTER_URL}/super-admin`);
    await expect(finPage.getByText(/Workspace restricted/i)).toBeVisible();
    await finCtx.close();
  });
});
