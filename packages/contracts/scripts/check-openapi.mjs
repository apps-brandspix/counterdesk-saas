import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const pkgRoot = resolve(import.meta.dirname, '..');
const specPath = join(pkgRoot, 'openapi.yaml');
const committedPath = join(pkgRoot, 'src', 'generated', 'api-types.ts');
const tempDir = mkdtempSync(join(tmpdir(), 'counterdesk-openapi-'));
const tempOut = join(tempDir, 'api-types.ts');

try {
  const cliEntry = resolve(
    require.resolve('openapi-typescript/package.json'),
    '..',
    'bin',
    'cli.js',
  );
  execFileSync(process.execPath, [cliEntry, specPath, '-o', tempOut], {
    stdio: 'inherit',
  });

  const normalize = (s) => s.replace(/\r\n/g, '\n').trim();
  const committed = normalize(readFileSync(committedPath, 'utf8'));
  const generated = normalize(readFileSync(tempOut, 'utf8'));

  if (committed !== generated) {
    console.error('Generated OpenAPI types are out of date. Run `pnpm openapi:generate`.');
    process.exit(1);
  }

  console.log('OpenAPI contract and generated client types are in sync.');
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
