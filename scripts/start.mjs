import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const STATE_DIR = path.join(ROOT, '.counterdesk');

const args = new Set(process.argv.slice(2));
const isDev = args.has('--dev');
const shouldOpen = args.has('--open');
const dryCheck = args.has('--dry-run');

function parseDotEnv(filePath) {
  if (!existsSync(filePath)) return {};
  const result = {};
  for (const rawLine of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function loadEnv() {
  const atlasEnv = parseDotEnv(path.join(ROOT, 'atlas-credentials.env'));
  const apiEnvPath = path.join(ROOT, 'apps', 'api', '.env');
  const tenantEnvPath = path.join(ROOT, 'apps', 'tenant', '.env');
  const masterEnvPath = path.join(ROOT, 'apps', 'master', '.env');
  const rootEnvPath = path.join(ROOT, '.env');

  const apiEnv = parseDotEnv(apiEnvPath);
  const tenantEnv = parseDotEnv(tenantEnvPath);
  const masterEnv = parseDotEnv(masterEnvPath);

  if (existsSync(rootEnvPath) || existsSync(apiEnvPath) || existsSync(atlasEnvPath(ROOT))) {
    const rootEnv = parseDotEnv(rootEnvPath);
    return {
      merged: { ...tenantEnv, ...masterEnv, ...atlasEnv, ...rootEnv, ...apiEnv, ...process.env },
      apiEnv,
      tenantEnv,
      masterEnv,
    };
  }

  const localEnvPath = path.join(STATE_DIR, '.env');
  if (!existsSync(localEnvPath)) {
    mkdirSync(STATE_DIR, { recursive: true });
    const templatePath = path.join(ROOT, '.env.example');
    let content = existsSync(templatePath)
      ? readFileSync(templatePath, 'utf8')
      : [
          'NODE_ENV=development',
          'API_PORT=4000',
          'TENANT_PORT=3001',
          'MASTER_PORT=3002',
          'MONGODB_DB_NAME=counterdesk',
          'TENANT_ORIGIN=http://localhost:3001',
          'MASTER_ORIGIN=http://localhost:3002',
          'NEXT_PUBLIC_TENANT_API_URL=http://localhost:4000',
          'NEXT_PUBLIC_MASTER_API_URL=http://localhost:4000',
          'NEXT_PUBLIC_TENANT_ORIGIN=http://localhost:3001',
        ].join('\n');

    content = content
      .replace(/replace-with-min-32-char-tenant-secret/g, randomBytes(32).toString('hex'))
      .replace(/replace-with-min-32-char-master-secret/g, randomBytes(32).toString('hex'))
      .replace(/replace-with-min-32-char-otp-hmac-secret/g, randomBytes(32).toString('hex'))
      .replace(/replace-with-32-byte-base64-encryption-key/g, randomBytes(32).toString('hex'));

    writeFileSync(localEnvPath, content, 'utf8');
    console.log('[start] Initialized local runtime config in .counterdesk/.env');
  }

  return {
    merged: { ...parseDotEnv(localEnvPath), ...atlasEnv, ...process.env },
    apiEnv,
    tenantEnv,
    masterEnv,
  };
}

function atlasEnvPath(rootDir) {
  return path.join(rootDir, 'atlas-credentials.env');
}

function resolvePnpmCommand() {
  const probe = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['--version'], {
    stdio: 'ignore',
    shell: process.platform === 'win32',
  });
  if (probe.status === 0) {
    return { cmd: process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', prefixArgs: [] };
  }
  return {
    cmd: process.platform === 'win32' ? 'npx.cmd' : 'npx',
    prefixArgs: ['--yes', 'pnpm@9.15.9'],
  };
}

function runSyncOrThrow(cmd, cmdArgs, env, cwd = ROOT) {
  const res = spawnSync(cmd, cmdArgs, {
    cwd,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    throw new Error(`Command "${cmd} ${cmdArgs.join(' ')}" exited with code ${res.status}`);
  }
}

async function waitForHttp(url, maxWaitMs = 60000) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return true;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/t', '/f'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // Already exited
    }
  }
}

function prefixStream(stream, label) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.length > 0) console.log(`[${label}] ${line}`);
    }
  });
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

async function main() {
  const { merged: env, apiEnv, tenantEnv, masterEnv } = loadEnv();
  if (!env.MONGODB_URI || env.MONGODB_URI.includes('replace-with-')) {
    throw new Error(
      'MONGODB_URI is not configured. Set MONGODB_URI in apps/api/.env, .env, or atlas-credentials.env.',
    );
  }

  const pnpm = resolvePnpmCommand();
  const apiPort = Number(env.API_PORT || '4000');
  const tenantPort = Number(env.TENANT_PORT || '3001');
  const masterPort = Number(env.MASTER_PORT || '3002');
  const apiOrigin = `http://localhost:${apiPort}`;
  const tenantOrigin =
    !env.TENANT_ORIGIN || env.TENANT_ORIGIN === 'http://localhost:3000'
      ? `http://localhost:${tenantPort}`
      : env.TENANT_ORIGIN;
  const masterOrigin =
    !env.MASTER_ORIGIN || env.MASTER_ORIGIN === 'http://localhost:3000'
      ? `http://localhost:${masterPort}`
      : env.MASTER_ORIGIN;

  const runtimeEnv = {
    ...env,
    NODE_ENV: isDev ? 'development' : 'production',
    API_PORT: String(apiPort),
    TENANT_PORT: String(tenantPort),
    MASTER_PORT: String(masterPort),
    TENANT_ORIGIN: tenantOrigin,
    MASTER_ORIGIN: masterOrigin,
    NEXT_PUBLIC_TENANT_API_URL: env.NEXT_PUBLIC_TENANT_API_URL || apiOrigin,
    NEXT_PUBLIC_MASTER_API_URL: env.NEXT_PUBLIC_MASTER_API_URL || apiOrigin,
    NEXT_PUBLIC_TENANT_ORIGIN: env.NEXT_PUBLIC_TENANT_ORIGIN || tenantOrigin,
  };

  if (isDev) {
    console.log('[start] Ensuring dev seed data (development mode only)...');
    runSyncOrThrow(pnpm.cmd, [...pnpm.prefixArgs, '--filter', '@counterdesk/api', 'db:seed:dev'], runtimeEnv);
  }

  if (!isDev) {
    const apiBuilt = existsSync(path.join(ROOT, 'apps', 'api', 'dist', 'main.js'));
    const tenantBuilt = existsSync(path.join(ROOT, 'apps', 'tenant', '.next', 'BUILD_ID'));
    const masterBuilt = existsSync(path.join(ROOT, 'apps', 'master', '.next', 'BUILD_ID'));
    if (!apiBuilt || !tenantBuilt || !masterBuilt) {
      console.log('[start] Building workspaces first...');
      runSyncOrThrow(pnpm.cmd, [...pnpm.prefixArgs, 'build'], runtimeEnv);
    }
  }

  if (dryCheck) {
    console.log('[start] Dry-run verification passed.');
    return;
  }

  const children = [];
  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n[start] Shutting down ServiceCard by BrandsPix...');
    for (const c of children) {
      killTree(c.pid);
    }
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  const specs = isDev
    ? [
        { name: 'api', cmd: pnpm.cmd, args: [...pnpm.prefixArgs, 'dev:api'], cwd: ROOT, appEnv: apiEnv },
        { name: 'tenant', cmd: pnpm.cmd, args: [...pnpm.prefixArgs, 'dev:tenant'], cwd: ROOT, appEnv: tenantEnv },
        { name: 'master', cmd: pnpm.cmd, args: [...pnpm.prefixArgs, 'dev:master'], cwd: ROOT, appEnv: masterEnv },
      ]
    : [
        { name: 'api', cmd: 'node', args: ['dist/main.js'], cwd: path.join(ROOT, 'apps', 'api'), appEnv: apiEnv },
        {
          name: 'tenant',
          cmd: 'node',
          args: ['node_modules/next/dist/bin/next', 'start', '-p', String(tenantPort)],
          cwd: path.join(ROOT, 'apps', 'tenant'),
          appEnv: tenantEnv,
        },
        {
          name: 'master',
          cmd: 'node',
          args: ['node_modules/next/dist/bin/next', 'start', '-p', String(masterPort)],
          cwd: path.join(ROOT, 'apps', 'master'),
          appEnv: masterEnv,
        },
      ];

  for (const spec of specs) {
    const childEnv = {
      ...runtimeEnv,
      ...spec.appEnv,
      NODE_ENV: runtimeEnv.NODE_ENV,
      ...process.env,
    };
    const child = spawn(spec.cmd, spec.args, {
      cwd: spec.cwd,
      env: childEnv,
      shell: process.platform === 'win32' && (spec.cmd.endsWith('.cmd') || spec.cmd === 'pnpm'),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    prefixStream(child.stdout, spec.name);
    prefixStream(child.stderr, `${spec.name}:err`);
    child.on('exit', (code) => {
      if (!shuttingDown) {
        console.error(`[start] "${spec.name}" exited unexpectedly with code ${code}`);
        void shutdown();
      }
    });
    children.push(child);
  }

  const apiUp = await waitForHttp(`http://127.0.0.1:${apiPort}/api/v1/health`);
  const tenantUp = await waitForHttp(`http://127.0.0.1:${tenantPort}`);
  const masterUp = await waitForHttp(`http://127.0.0.1:${masterPort}`);

  if (!apiUp || !tenantUp || !masterUp) {
    console.error('[start] One or more services failed health checks within timeout.');
    await shutdown();
    return;
  }

  console.log('\n============================================================');
  console.log(' ServiceCard by BrandsPix — Separate Origins');
  console.log('------------------------------------------------------------');
  console.log(` REST API:         ${apiOrigin}`);
  console.log(` Tenant App:       ${tenantOrigin}`);
  console.log(` Master Dashboard: ${masterOrigin}`);
  console.log(' Press Ctrl+C to stop.');
  console.log('============================================================\n');

  if (shouldOpen) {
    openBrowser(tenantOrigin);
  }
}

main().catch((err) => {
  console.error('[start] Fatal error:', err);
  process.exit(1);
});
