/* global AbortController, fetch */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const API_URL = (process.env['VERIFY_API_URL'] || 'https://counterdesk-saas.onrender.com').replace(
  /\/+$/,
  '',
);
const TENANT_URL = (process.env['VERIFY_TENANT_URL'] || 'https://servicecard-app.vercel.app').replace(
  /\/+$/,
  '',
);
const MASTER_URL = (
  process.env['VERIFY_MASTER_URL'] || 'https://servicecard-master.vercel.app'
).replace(/\/+$/, '');
const RESULTS_PATH = process.env['VERIFY_RESULTS_FILE'] || 'verify-results.json';

async function timedFetch(url, options = {}, timeoutMs = 20_000) {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const body = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      latencyMs: Date.now() - started,
      headers: Object.fromEntries(res.headers.entries()),
      body,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - started,
      headers: {},
      body: '',
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function verifyApiHealth() {
  const expectCommit =
    process.env['VERIFY_EXPECT_API_COMMIT'] === 'true'
      ? (process.env['GITHUB_SHA'] || '').slice(0, 7)
      : '';
  const maxAttempts = expectCommit ? 18 : 4;
  let last = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await timedFetch(`${API_URL}/api/v1/health`, {}, 25_000);
    let parsed = null;
    try {
      parsed = JSON.parse(res.body);
    } catch {
      parsed = null;
    }

    const healthy =
      res.status === 200 &&
      parsed?.status === 'ok' &&
      parsed?.checks?.mongodb === 'up';
    const commitMatched = !expectCommit || !parsed?.commit || parsed.commit === expectCommit;

    last = {
      name: 'Render API Health',
      url: `${API_URL}/api/v1/health`,
      ok: healthy && commitMatched,
      status: res.status,
      latencyMs: res.latencyMs,
      mongodb: parsed?.checks?.mongodb ?? 'unknown',
      commit: parsed?.commit ?? null,
      expectedCommit: expectCommit || null,
      detail: healthy
        ? commitMatched
          ? `MongoDB ${parsed.checks.mongodb}${parsed.commit ? `, commit ${parsed.commit}` : ''}`
          : `Waiting for commit ${expectCommit} (currently ${parsed?.commit ?? 'none'})`
        : res.error || `HTTP ${res.status}`,
    };

    if (last.ok) {
      return last;
    }
    if (attempt < maxAttempts) {
      await delay(10_000);
    }
  }
  return last;
}

async function verifyFrontendPage(name, url) {
  const maxAttempts = 4;
  let last = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await timedFetch(url, { redirect: 'follow' }, 20_000);
    const hasMiddlewareError = res.body.includes('MIDDLEWARE_INVOCATION_FAILED');
    const hasBrand = /ServiceCard/i.test(res.body);
    const ok = res.status === 200 && !hasMiddlewareError && hasBrand;

    last = {
      name,
      url,
      ok,
      status: res.status,
      latencyMs: res.latencyMs,
      detail: ok
        ? 'HTTP 200, ServiceCard rendered'
        : hasMiddlewareError
          ? '500 MIDDLEWARE_INVOCATION_FAILED'
          : res.error || `HTTP ${res.status}${hasBrand ? '' : ' (brand text missing)'}`,
    };
    if (ok) {
      return last;
    }
    if (attempt < maxAttempts) {
      await delay(5_000);
    }
  }
  return last;
}

async function verifyCors(name, endpoint, origin) {
  const res = await timedFetch(
    `${API_URL}${endpoint}`,
    {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,authorization',
      },
    },
    20_000,
  );
  const allowOrigin = res.headers['access-control-allow-origin'] || '';
  const ok = res.status >= 200 && res.status < 300 && allowOrigin === origin;
  return {
    name,
    url: `${API_URL}${endpoint}`,
    ok,
    status: res.status,
    latencyMs: res.latencyMs,
    detail: ok
      ? `CORS allowed for ${origin}`
      : res.error || `HTTP ${res.status}, ACAO="${allowOrigin}"`,
  };
}

async function runVerify() {
  const checks = await Promise.all([
    verifyApiHealth(),
    verifyFrontendPage('Vercel Tenant Login', `${TENANT_URL}/login`),
    verifyFrontendPage('Vercel Master Login', `${MASTER_URL}/login`),
    verifyCors('CORS Tenant -> API', '/api/v1/auth/login', TENANT_URL),
    verifyCors('CORS Master -> API', '/admin/v1/auth/login', MASTER_URL),
  ]);

  const allOk = checks.every((c) => c.ok);
  const payload = {
    allOk,
    checkedAt: new Date().toISOString(),
    checks,
  };
  writeFileSync(RESULTS_PATH, JSON.stringify(payload, null, 2), 'utf8');
  for (const c of checks) {
    console.log(`${c.ok ? '[PASS]' : '[FAIL]'} ${c.name}: ${c.detail} (${c.latencyMs}ms)`);
  }
  return payload;
}

function statusBadge(value) {
  switch (value) {
    case 'success':
    case 'true':
    case true:
      return '✅ Success';
    case 'skipped':
      return '⏭️ Skipped';
    case 'cancelled':
      return '🚫 Cancelled';
    case 'failure':
    case false:
      return '❌ Failed';
    default:
      return `ℹ️ ${value || 'N/A'}`;
  }
}

function buildReports() {
  const sha = (process.env['GITHUB_SHA'] || 'local').slice(0, 7);
  const fullSha = process.env['GITHUB_SHA'] || 'local';
  const branch = process.env['GITHUB_REF_NAME'] || 'main';
  const actor = process.env['GITHUB_ACTOR'] || 'developer';
  const eventName = process.env['GITHUB_EVENT_NAME'] || 'manual';
  const repo = process.env['GITHUB_REPOSITORY'] || 'servicecard-saas';
  const serverUrl = process.env['GITHUB_SERVER_URL'] || 'https://github.com';
  const runId = process.env['GITHUB_RUN_ID'] || '';
  const runUrl = runId ? `${serverUrl}/${repo}/actions/runs/${runId}` : '';
  const commitMsg = (process.env['COMMIT_MESSAGE'] || '').split(/\r?\n/)[0].slice(0, 120);

  const ciStatus = process.env['CI_RESULT'] || 'unknown';
  const apiDeployStatus = process.env['DEPLOY_API_RESULT'] || 'skipped';
  const tenantDeployStatus = process.env['DEPLOY_TENANT_RESULT'] || 'skipped';
  const masterDeployStatus = process.env['DEPLOY_MASTER_RESULT'] || 'skipped';
  const verifyJobStatus = process.env['VERIFY_RESULT'] || 'skipped';

  let verifyData = null;
  if (existsSync(RESULTS_PATH)) {
    try {
      verifyData = JSON.parse(readFileSync(RESULTS_PATH, 'utf8'));
    } catch {
      verifyData = null;
    }
  }

  const statuses = [ciStatus, apiDeployStatus, tenantDeployStatus, masterDeployStatus, verifyJobStatus];
  const hasFailure =
    statuses.includes('failure') ||
    statuses.includes('cancelled') ||
    (verifyData && !verifyData.allOk);
  const overallLabel = hasFailure ? '❌ FAILED' : '✅ SUCCEEDED';
  const subject = `[ServiceCard] ${overallLabel} — ${branch} (${sha})`;

  const lines = [
    `## ServiceCard CI/CD Deployment Report — ${overallLabel}`,
    '',
    `- **Repository:** \`${repo}\` (\`${branch}\`)`,
    `- **Commit:** \`${sha}\`${commitMsg ? ` — ${commitMsg}` : ''}`,
    `- **Triggered by:** \`${actor}\` via \`${eventName}\``,
    ...(runUrl ? [`- **Workflow Run:** [View GitHub Actions logs](${runUrl})`] : []),
    '',
    '### Pipeline Stages',
    '| Stage | Target | Status |',
    '|---|---|---|',
    `| Monorepo CI | OpenAPI, Build, Lint, Typecheck, Tests | ${statusBadge(ciStatus)} |`,
    `| Render API | [counterdesk-saas.onrender.com](${API_URL}/api/v1/health) | ${statusBadge(apiDeployStatus)} |`,
    `| Vercel Tenant | [servicecard-app.vercel.app](${TENANT_URL}/login) | ${statusBadge(tenantDeployStatus)} |`,
    `| Vercel Master | [servicecard-master.vercel.app](${MASTER_URL}/login) | ${statusBadge(masterDeployStatus)} |`,
    `| Live Smoke & CORS | Health, Login Pages, Preflight | ${statusBadge(verifyJobStatus)} |`,
    '',
  ];

  if (verifyData?.checks?.length) {
    lines.push('### Live Endpoint & CORS Checks');
    lines.push('| Check | Status | HTTP | Latency | Details |');
    lines.push('|---|---|---|---|---|');
    for (const c of verifyData.checks) {
      lines.push(
        `| [${c.name}](${c.url}) | ${c.ok ? '✅ Pass' : '❌ Fail'} | ${c.status || 'ERR'} | ${c.latencyMs}ms | ${c.detail} |`,
      );
    }
    lines.push('');
  }

  const markdown = lines.join('\n');
  writeFileSync('report.md', markdown, 'utf8');
  writeFileSync('report-subject.txt', subject, 'utf8');

  const summaryPath = process.env['GITHUB_STEP_SUMMARY'];
  if (summaryPath) {
    appendFileSync(summaryPath, `${markdown}\n`, 'utf8');
  }

  const headerColor = hasFailure ? '#B42318' : '#0E7A58';
  const rowsHtml = [
    ['Monorepo CI', 'OpenAPI, Build, Lint, Typecheck, Tests', statusBadge(ciStatus)],
    ['Render API', API_URL, statusBadge(apiDeployStatus)],
    ['Vercel Tenant', TENANT_URL, statusBadge(tenantDeployStatus)],
    ['Vercel Master', MASTER_URL, statusBadge(masterDeployStatus)],
    ['Live Smoke & CORS', 'Health, Login Pages, Preflight', statusBadge(verifyJobStatus)],
  ]
    .map(
      ([stage, target, st]) =>
        `<tr><td style="padding:8px;border-bottom:1px solid #e5e7eb;"><strong>${stage}</strong></td><td style="padding:8px;border-bottom:1px solid #e5e7eb;">${target}</td><td style="padding:8px;border-bottom:1px solid #e5e7eb;">${st}</td></tr>`,
    )
    .join('');

  const verifyHtml = verifyData?.checks?.length
    ? `<h3>Live Verification</h3><table style="border-collapse:collapse;width:100%;font-size:13px;">${verifyData.checks
        .map(
          (c) =>
            `<tr><td style="padding:6px;border-bottom:1px solid #e5e7eb;">${c.ok ? '✅' : '❌'} <strong>${c.name}</strong></td><td style="padding:6px;border-bottom:1px solid #e5e7eb;">HTTP ${c.status || 'ERR'} (${c.latencyMs}ms)</td><td style="padding:6px;border-bottom:1px solid #e5e7eb;">${c.detail}</td></tr>`,
        )
        .join('')}</table>`
    : '';

  const html = `
  <div style="font-family:Inter,Arial,sans-serif;max-width:680px;margin:0 auto;color:#1d1f1e;">
    <div style="background:${headerColor};color:#ffffff;padding:18px 22px;border-radius:14px 14px 0 0;">
      <div style="font-size:20px;font-weight:800;">ServiceCard <span style="font-size:12px;font-weight:500;opacity:0.85;">by BrandsPix</span></div>
      <div style="margin-top:4px;font-size:14px;">Deployment Report: ${overallLabel}</div>
    </div>
    <div style="border:1px solid #e5e7eb;border-top:none;padding:18px 22px;border-radius:0 0 14px 14px;background:#ffffff;">
      <p style="font-size:13px;margin-top:0;">
        <strong>Branch:</strong> ${branch} &nbsp;|&nbsp;
        <strong>Commit:</strong> <code>${fullSha.slice(0, 7)}</code> &nbsp;|&nbsp;
        <strong>Actor:</strong> ${actor}
      </p>
      ${commitMsg ? `<p style="font-size:13px;color:#4b5563;">${commitMsg}</p>` : ''}
      <table style="border-collapse:collapse;width:100%;font-size:13px;margin:14px 0;">
        <thead><tr style="background:#f9fafb;text-align:left;"><th style="padding:8px;">Stage</th><th style="padding:8px;">Target</th><th style="padding:8px;">Status</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      ${verifyHtml}
      ${runUrl ? `<p style="margin-top:16px;font-size:13px;"><a href="${runUrl}" style="color:#0E7A58;font-weight:600;">Open GitHub Actions Run Logs &rarr;</a></p>` : ''}
    </div>
  </div>`;
  writeFileSync('report.html', html.trim(), 'utf8');
}

const args = new Set(process.argv.slice(2));
let verifyFailed = false;

if (args.has('--verify')) {
  const result = await runVerify();
  verifyFailed = !result.allOk;
}
if (args.has('--report')) {
  buildReports();
}
if (verifyFailed && !args.has('--no-exit-on-verify-fail')) {
  process.exit(1);
}
