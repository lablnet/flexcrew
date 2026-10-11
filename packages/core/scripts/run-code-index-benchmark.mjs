import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
let executable = process.execPath;
try {
  const Database = require('better-sqlite3');
  new Database(':memory:').close();
} catch (error) {
  if (error.code !== 'ERR_DLOPEN_FAILED') throw error;
  // The workspace intentionally rebuilds SQLite for Electron. Use that ABI without rebuilding
  // the dependency and breaking the desktop app's next launch.
  executable = require(path.resolve(root, '../../apps/desktop/node_modules/electron'));
}
// `--script scale` (or `retrieval`, `agent`) picks another benchmark; the default is the comparison.
const args = process.argv.slice(2);
const named = args.indexOf('--script');
const script = named >= 0 ? `scripts/code-index-${args.splice(named, 2)[1]}.ts` : 'scripts/benchmark-code-index.ts';
const result = spawnSync(executable, ['--import', 'tsx', script, ...args], {
  cwd: root, stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
