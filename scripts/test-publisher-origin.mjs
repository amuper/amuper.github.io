import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publisher = resolve(root, 'scripts/publish-snapshot.mjs');

function run(origin) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(process.execPath, [publisher], {
      cwd: root,
      env: { ...process.env, AIRHELPER_API_ORIGIN: origin, AIRHELPER_LOCALES: 'en-US' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => resolveResult({ code, stderr }));
  });
}

const rejected = [
  ['http://panel.example.test', 'valid HTTPS origin'],
  ['https://user:pass@panel.example.test', 'credentials'],
  ['https://panel.example.test/api', 'path'],
  ['https://panel.example.test/?locale=en-US', 'query'],
  ['https://panel.example.test/#fragment', 'fragment'],
];

for (const [origin, reason] of rejected) {
  const result = await run(origin);
  assert.notEqual(result.code, 0, `publisher must reject ${reason}`);
  assert.match(result.stderr, /bare HTTPS origin|valid HTTPS origin/);
}

console.log(`Publisher origin validation passed for ${rejected.length} invalid origins.`);
