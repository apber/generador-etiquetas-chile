// The app's server as Cloudflare runs it: bundled by wrangler. layoutLabel and cleanLabel travel to the browser page as
// text (Function.prototype.toString), so the bundle must not add helpers to them that the page does not have: with
// wrangler's default keep_names, esbuild writes __name(…) inside the functions and every label failed (16-12-2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js');
const skip = existsSync(wrangler) ? false : 'sin wrangler (npm ci)';

for (const [nombre, env] of [['dev', ''], ['producción', 'produccion']]) {
  test(`worker bundle (${nombre}): the code sent to the page is self-contained`, { skip }, () => {
    const out = mkdtempSync(join(tmpdir(), 'worker-'));
    try {
      execFileSync(process.execPath, [wrangler, 'deploy', '-c', 'worker/wrangler.toml', `--env=${env}`, '--dry-run', '--outdir', out],
        { cwd: root, stdio: 'pipe', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
      const js = readFileSync(join(out, 'index.js'), 'utf8');
      for (const fn of ['layoutLabel', 'cleanLabel']) assert.match(js, new RegExp(`function ${fn}\\(`), `${fn} is in the bundle`);
      assert.doesNotMatch(js, /\b__name\(/, 'keep_names = false in worker/wrangler.toml');
    } finally { rmSync(out, { recursive: true, force: true }); }
  });
}
