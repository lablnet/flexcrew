import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

function executableForPlatform(platform) {
  if (platform === 'darwin') return 'Electron.app/Contents/MacOS/Electron';
  if (platform === 'win32') return 'electron.exe';
  if (platform === 'linux' || platform === 'freebsd' || platform === 'openbsd') return 'electron';
  throw new Error(`Electron is not supported on ${platform}.`);
}

/** Check the actual runtime, not just the npm package or an incomplete dist directory. */
export function inspectElectronRuntime(
  packageDirectory,
  platform = process.platform,
  overrideDirectory
) {
  const relativeExecutable = executableForPlatform(platform);
  const runtimeDirectory = overrideDirectory
    ? path.resolve(overrideDirectory)
    : path.join(packageDirectory, 'dist');
  const executable = path.join(runtimeDirectory, relativeExecutable);
  try {
    const expectedVersion = JSON.parse(
      fs.readFileSync(path.join(packageDirectory, 'package.json'), 'utf8')
    ).version;
    const installedVersion = fs
      .readFileSync(path.join(runtimeDirectory, 'version'), 'utf8')
      .trim()
      .replace(/^v/, '');
    const marker = fs.readFileSync(path.join(packageDirectory, 'path.txt'), 'utf8').trim();
    if (
      installedVersion !== expectedVersion ||
      marker !== relativeExecutable ||
      !fs.statSync(executable).isFile()
    ) {
      return { ready: false, executable };
    }
    fs.accessSync(executable, platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK);
    return { ready: true, executable };
  } catch (error) {
    if (!['ENOENT', 'EACCES', 'ENOTDIR'].includes(error.code)) throw error;
    return { ready: false, executable };
  }
}

// Some Node versions can exit while the upstream installer's download promise is
// still pending. Keep the installer alive until it publishes a complete runtime.
const installerRunner = `
  const fs = require('node:fs');
  const path = require('node:path');
  const [installer, directory, executable] = process.argv.slice(1);
  const expectedVersion = require(path.join(directory, 'package.json')).version;
  const keepAlive = setInterval(() => {
    try {
      const version = fs.readFileSync(path.join(directory, 'dist', 'version'), 'utf8').trim().replace(/^v/, '');
      if (version === expectedVersion && fs.existsSync(path.join(directory, 'path.txt')) && fs.existsSync(executable)) clearInterval(keepAlive);
    } catch { /* The installer has not published the runtime yet. */ }
  }, 200);
  require(installer);
`;

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else
        reject(
          new Error(
            `Electron setup failed (${signal ?? `exit ${code}`}). Check network access and free disk space, then run pnpm --filter @flexcrew/desktop rebuild:electron.`
          )
        );
    });
  });
}

/** Probe in Electron's Node runtime, since system Node and Electron use different addon ABIs. */
function probeSqlite(executable, cwd) {
  return new Promise((resolve, reject) => {
    const script =
      "const Database = require('better-sqlite3'); const db = new Database(':memory:'); db.prepare('SELECT 1').get(); db.close();";
    const child = spawn(executable, ['-e', script], {
      cwd,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'ignore', 'pipe'],
      timeout: 20000,
    });
    let details = '';
    child.stderr.on('data', (chunk) => {
      details = (details + chunk.toString()).slice(-16000);
    });
    child.once('error', reject);
    child.once('close', (code, signal) =>
      resolve({ code, details: signal ? `Electron exited with ${signal}. ${details}` : details })
    );
  });
}

/** Rebuild only a recognized native-addon mismatch and verify the resulting binding. */
export async function ensureElectronSqlite({ probe, rebuild, force = false }) {
  const initial = await probe();
  if (initial.code === 0 && !force) return;
  if (
    !force &&
    !/NODE_MODULE_VERSION|compiled against a different Node|Could not locate the bindings file/i.test(
      initial.details
    )
  ) {
    throw new Error(`Could not verify SQLite under Electron: ${initial.details}`);
  }
  console.log('Rebuilding SQLite for the installed Electron runtime…');
  await rebuild();
  const repaired = await probe();
  if (repaired.code !== 0)
    throw new Error(`SQLite still cannot load under Electron: ${repaired.details}`);
}

/** Native rebuild tools delete their build directory first; retain a working binding on failure. */
export async function preserveNativeBinding(filename, operation) {
  const previous = fs.existsSync(filename) ? fs.readFileSync(filename) : undefined;
  try {
    return await operation();
  } catch (error) {
    if (previous) {
      fs.mkdirSync(path.dirname(filename), { recursive: true });
      fs.writeFileSync(filename, previous, { mode: 0o755 });
    } else {
      fs.rmSync(filename, { force: true });
    }
    throw error;
  }
}

/** Repair only missing/incomplete runtimes; use Electron's checksum-verified installer. */
export async function ensureElectronRuntime(
  packageDirectory,
  { platform = process.platform, timeoutMs = 300000, env = process.env, checkOnly = false } = {}
) {
  const status = inspectElectronRuntime(
    packageDirectory,
    platform,
    env.ELECTRON_OVERRIDE_DIST_PATH
  );
  if (status.ready) return { ...status, repaired: false };
  if (checkOnly)
    throw new Error(
      'Electron runtime is missing or incomplete. Run pnpm --filter @flexcrew/desktop rebuild:electron.'
    );
  if (env.ELECTRON_SKIP_BINARY_DOWNLOAD)
    throw new Error(
      'Electron runtime is missing. Unset ELECTRON_SKIP_BINARY_DOWNLOAD and run pnpm --filter @flexcrew/desktop rebuild:electron.'
    );
  if (env.ELECTRON_OVERRIDE_DIST_PATH)
    throw new Error(
      'Electron runtime is missing. Verify ELECTRON_OVERRIDE_DIST_PATH or unset it before repairing the installation.'
    );

  console.log(
    'Electron runtime is missing or incomplete. Installing the version from the lockfile…'
  );
  await run(
    process.execPath,
    [
      '--input-type=commonjs',
      '-e',
      installerRunner,
      path.join(packageDirectory, 'install.js'),
      packageDirectory,
      status.executable,
    ],
    { env, timeout: timeoutMs }
  );
  const repaired = inspectElectronRuntime(packageDirectory, platform);
  if (!repaired.ready)
    throw new Error(
      'Electron installer finished without a complete runtime. Check disk space and rerun pnpm --filter @flexcrew/desktop rebuild:electron.'
    );
  return { ...repaired, repaired: true };
}

async function main() {
  const packageDirectory = path.dirname(require.resolve('electron/package.json'));
  // Preserve intentional build-only installs, but do not pretend desktop can launch.
  if (process.argv.includes('--install') && process.env.ELECTRON_SKIP_BINARY_DOWNLOAD) return;
  const result = await ensureElectronRuntime(packageDirectory, {
    checkOnly: process.argv.includes('--check'),
  });
  if (process.argv.includes('--required')) {
    const cwd = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
    const binding = path.join(
      path.dirname(require.resolve('better-sqlite3/package.json')),
      'build/Release/better_sqlite3.node'
    );
    await preserveNativeBinding(binding, () =>
      ensureElectronSqlite({
        probe: () => probeSqlite(result.executable, cwd),
        force: process.argv.includes('--force-native'),
        rebuild: () =>
          run(
            process.execPath,
            [require.resolve('@electron/rebuild/lib/cli.js'), '-f', '-o', 'better-sqlite3'],
            { cwd }
          ),
      })
    );
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
