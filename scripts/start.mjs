import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startReverseProxy } from './proxy.mjs';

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
    const val = line.slice(eqIdx + 1).trim();
    result[key] = val;
  }
  return result;
}

function ensureLocalEnv() {
  const rootEnvPath = path.join(ROOT, '.env');
  if (existsSync(rootEnvPath)) {
    return { ...parseDotEnv(rootEnvPath), ...process.env };
  }

  const localEnvPath = path.join(STATE_DIR, '.env');
  if (!existsSync(localEnvPath)) {
    mkdirSync(STATE_DIR, { recursive: true });
    const templatePath = path.join(ROOT, '.env.example');
    let content = existsSync(templatePath)
      ? readFileSync(templatePath, 'utf8')
      : [
          'NODE_ENV=development',
          'PROXY_PORT=3000',
          'API_PORT=4000',
          'DATABASE_URL=postgres://postgres:postgres@localhost:5432/counterdesk',
          'REDIS_URL=redis://localhost:6379',
          'TENANT_ORIGIN=http://localhost:3000',
          'MASTER_ORIGIN=http://localhost:3000',
          'NEXT_PUBLIC_TENANT_API_URL=http://localhost:3000',
          'NEXT_PUBLIC_MASTER_API_URL=http://localhost:3000',
          'NEXT_PUBLIC_TENANT_ORIGIN=http://localhost:3000',
        ].join('\n');

    content = content
      .replace(/replace-with-local-dev-password/g, 'postgres')
      .replace(/replace-with-min-32-char-tenant-secret/g, randomBytes(32).toString('hex'))
      .replace(/replace-with-min-32-char-master-secret/g, randomBytes(32).toString('hex'))
      .replace(/replace-with-32-byte-base64-encryption-key/g, randomBytes(32).toString('hex'));

    writeFileSync(localEnvPath, content, 'utf8');
    console.log('[start] Initialized local runtime config in .counterdesk/.env');
  }

  return { ...parseDotEnv(localEnvPath), ...process.env };
}

function testTcp(host, port, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const done = (ok) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(ok);
      }
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
    socket.connect(port, host);
  });
}

async function waitForTcp(host, port, maxWaitMs = 30000) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    if (await testTcp(host, port, 800)) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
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

function findLocalPgBin() {
  if (process.platform !== 'win32') return null;
  for (const ver of ['18', '17', '16', '15']) {
    const candidate = `C:\\Program Files\\PostgreSQL\\${ver}\\bin`;
    if (existsSync(path.join(candidate, 'postgres.exe'))) {
      return candidate;
    }
  }
  return null;
}

function runSyncOrThrow(cmd, cmdArgs, env, cwd = ROOT) {
  const res = spawnSync(cmd, cmdArgs, {
    cwd,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32' && cmd === 'pnpm',
  });
  if (res.status !== 0) {
    throw new Error(`Command "${cmd} ${cmdArgs.join(' ')}" exited with code ${res.status}`);
  }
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

function canConnectPg(databaseUrl) {
  const res = spawnSync(
    'node',
    [
      '-e',
      "const { Pool } = require('pg'); const p = new Pool({ connectionString: process.argv[1], connectionTimeoutMillis: 2000 }); p.query('SELECT 1').then(() => p.end()).then(() => process.exit(0)).catch(() => process.exit(1));",
      databaseUrl,
    ],
    { cwd: path.join(ROOT, 'apps', 'api'), stdio: 'ignore' },
  );
  return res.status === 0;
}

async function ensureDatabase(env, hasExplicitRootEnv) {
  const dbUrl = new URL(env.DATABASE_URL);
  const host = dbUrl.hostname || '127.0.0.1';
  const port = Number(dbUrl.port || '5432');

  if ((await testTcp(host, port)) && canConnectPg(env.DATABASE_URL)) {
    console.log(`[start] Connected to PostgreSQL at ${host}:${port}`);
    return { env, stopPg: async () => {} };
  }

  if (!hasExplicitRootEnv) {
    const dockerCheck = spawnSync('docker', ['info'], { stdio: 'ignore' });
    if (dockerCheck.status === 0 && !(await testTcp(host, port))) {
      console.log('[start] Starting Postgres & Redis via docker compose...');
      runSyncOrThrow('docker', ['compose', 'up', '-d', 'postgres', 'redis'], env);
      if ((await waitForTcp(host, port, 30000)) && canConnectPg(env.DATABASE_URL)) {
        return { env, stopPg: async () => {} };
      }
    }

    const pgBin = findLocalPgBin();
    if (pgBin) {
      const pgPort = 55432;
      const pgData = path.join(STATE_DIR, 'pgdata');
      mkdirSync(STATE_DIR, { recursive: true });
      const nextEnv = {
        ...env,
        DATABASE_URL: `postgresql://postgres@127.0.0.1:${pgPort}/counterdesk`,
      };

      if ((await testTcp('127.0.0.1', pgPort)) && canConnectPg(nextEnv.DATABASE_URL)) {
        console.log(`[start] Connected to local PostgreSQL on port ${pgPort}`);
        return { env: nextEnv, stopPg: async () => {} };
      }

      if (!existsSync(path.join(pgData, 'PG_VERSION'))) {
        console.log('[start] Initializing persistent local PostgreSQL cluster at .counterdesk/pgdata ...');
        runSyncOrThrow(
          path.join(pgBin, 'initdb.exe'),
          ['-D', pgData, '-U', 'postgres', '-A', 'trust', '--encoding=UTF8', '--locale=C'],
          nextEnv,
        );
      }

      console.log(`[start] Starting local PostgreSQL (${pgBin}) on 127.0.0.1:${pgPort}...`);
      const pgChild = spawn(
        path.join(pgBin, 'postgres.exe'),
        ['-D', pgData, '-p', String(pgPort), '-k', pgData],
        {
          cwd: ROOT,
          env: nextEnv,
          stdio: 'ignore',
        },
      );

      if (!(await waitForTcp('127.0.0.1', pgPort, 20000))) {
        killTree(pgChild.pid);
        throw new Error('Local PostgreSQL did not become ready on port 55432.');
      }

      spawnSync(
        path.join(pgBin, 'createdb.exe'),
        ['-h', '127.0.0.1', '-p', String(pgPort), '-U', 'postgres', 'counterdesk'],
        { stdio: 'ignore' },
      );

      return {
        env: nextEnv,
        stopPg: async () => {
          spawnSync(path.join(pgBin, 'pg_ctl.exe'), ['-D', pgData, 'stop', '-m', 'fast'], { stdio: 'ignore' });
        },
      };
    }
  }

  throw new Error(
    `Cannot connect/authenticate to PostgreSQL using ${host}:${port}. Update DATABASE_URL in .env or ensure Docker Desktop is running.`,
  );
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
  const hasExplicitRootEnv = existsSync(path.join(ROOT, '.env'));
  const baseEnv = ensureLocalEnv();
  const { env, stopPg } = await ensureDatabase(baseEnv, hasExplicitRootEnv);

  const proxyPort = Number(env.PROXY_PORT || '3000');
  const apiPort = Number(env.API_PORT || '4000');
  const tenantPort = 3001;
  const masterPort = 3002;
  const publicOrigin = `http://localhost:${proxyPort}`;

  const redisUrl = new URL(env.REDIS_URL || 'redis://127.0.0.1:6379');
  const redisUp = await testTcp(redisUrl.hostname || '127.0.0.1', Number(redisUrl.port || '6379'));
  if (!redisUp) {
    console.log(`[start] Redis not reachable at ${redisUrl.host} — running API with SKIP_HEALTH_DEPS=true.`);
  }

  const runtimeEnv = {
    ...env,
    NODE_ENV: isDev ? 'development' : 'production',
    API_PORT: String(apiPort),
    TENANT_ORIGIN: publicOrigin,
    MASTER_ORIGIN: publicOrigin,
    NEXT_PUBLIC_TENANT_API_URL: publicOrigin,
    NEXT_PUBLIC_MASTER_API_URL: publicOrigin,
    NEXT_PUBLIC_TENANT_ORIGIN: publicOrigin,
    SKIP_HEALTH_DEPS: redisUp ? (env.SKIP_HEALTH_DEPS || 'false') : 'true',
  };

  console.log('[start] Applying database migrations...');
  runSyncOrThrow('pnpm', ['--filter', '@counterdesk/api', 'db:migrate'], runtimeEnv);

  const checkSeed = spawnSync(
    'node',
    [
      '-e',
      "const { Pool } = require('pg'); const p = new Pool({ connectionString: process.env.DATABASE_URL }); p.query('SELECT COUNT(*)::int AS c FROM tenants').then(r => { console.log(r.rows[0].c); p.end(); }).catch(() => { console.log(0); p.end(); });",
    ],
    { cwd: path.join(ROOT, 'apps', 'api'), env: runtimeEnv, encoding: 'utf8' },
  );
  if (String(checkSeed.stdout).trim() === '0') {
    console.log('[start] Database is empty — running initial seed...');
    runSyncOrThrow('pnpm', ['--filter', '@counterdesk/api', 'db:seed'], runtimeEnv);
  }

  if (!isDev) {
    const apiBuilt = existsSync(path.join(ROOT, 'apps', 'api', 'dist', 'main.js'));
    const tenantBuilt = existsSync(path.join(ROOT, 'apps', 'tenant', '.next', 'BUILD_ID'));
    const masterBuilt = existsSync(path.join(ROOT, 'apps', 'master', '.next', 'BUILD_ID'));
    if (!apiBuilt || !tenantBuilt || !masterBuilt) {
      console.log('[start] Building workspaces first...');
      runSyncOrThrow('pnpm', ['build'], runtimeEnv);
    }
  }

  if (dryCheck) {
    console.log('[start] Dry-run verification passed.');
    await stopPg();
    return;
  }

  const children = [];
  let proxyServer = null;
  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\n[start] Shutting down Counter Desk SaaS...');
    if (proxyServer) {
      await new Promise((resolve) => proxyServer.close(() => resolve()));
    }
    for (const c of children) {
      killTree(c.pid);
    }
    await stopPg();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  const specs = isDev
    ? [
        { name: 'api', cmd: 'pnpm', args: ['dev:api'], cwd: ROOT },
        { name: 'tenant', cmd: 'pnpm', args: ['dev:tenant'], cwd: ROOT },
        { name: 'master', cmd: 'pnpm', args: ['dev:master'], cwd: ROOT },
      ]
    : [
        { name: 'api', cmd: 'node', args: ['dist/main.js'], cwd: path.join(ROOT, 'apps', 'api') },
        {
          name: 'tenant',
          cmd: 'node',
          args: ['node_modules/next/dist/bin/next', 'start', '-p', String(tenantPort)],
          cwd: path.join(ROOT, 'apps', 'tenant'),
        },
        {
          name: 'master',
          cmd: 'node',
          args: ['node_modules/next/dist/bin/next', 'start', '-p', String(masterPort)],
          cwd: path.join(ROOT, 'apps', 'master'),
        },
      ];

  for (const spec of specs) {
    const child = spawn(spec.cmd, spec.args, {
      cwd: spec.cwd,
      env: runtimeEnv,
      shell: process.platform === 'win32' && spec.cmd === 'pnpm',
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

  proxyServer = await startReverseProxy({
    listenPort: proxyPort,
    tenantPort,
    masterPort,
    apiPort,
  });
  console.log(`[proxy] Reverse proxy active at ${publicOrigin} (/app -> :${tenantPort}, /admin -> :${masterPort}, /api -> :${apiPort})`);

  const apiUp = await waitForHttp(`${publicOrigin}/api`);
  const tenantUp = await waitForHttp(`${publicOrigin}/app/login`);
  const masterUp = await waitForHttp(`${publicOrigin}/admin/login`);

  if (!apiUp || !tenantUp || !masterUp) {
    console.error('[start] One or more services failed single-origin health checks within timeout.');
    await shutdown();
    return;
  }

  console.log('\n============================================================');
  console.log(` Counter Desk SaaS — Single Origin (${publicOrigin})`);
  console.log('------------------------------------------------------------');
  console.log(` Tenant Dashboard: ${publicOrigin}/app`);
  console.log(` Tenant Login:     ${publicOrigin}/login`);
  console.log(` Master Dashboard: ${publicOrigin}/admin`);
  console.log(` Master Login:     ${publicOrigin}/admin/login`);
  console.log(` REST API:         ${publicOrigin}/api`);
  console.log('------------------------------------------------------------');
  console.log(' Dev credentials (password: CounterDesk#Dev2026!):');
  console.log('   Owner:          owner@srimobile.local');
  console.log('   Staff:          staff@srimobile.local');
  console.log('   Technician:     tech@srimobile.local');
  console.log('   Master Admin:   admin@counterdesk.local');
  console.log(' Press Ctrl+C to stop.');
  console.log('============================================================\n');

  if (shouldOpen) {
    openBrowser(publicOrigin);
  }
}

main().catch((err) => {
  console.error('[start] Fatal error:', err);
  process.exit(1);
});
