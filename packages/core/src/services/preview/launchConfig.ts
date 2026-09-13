/**
 * `.flexcrew/launch.json`: the dev servers of a project. Parsing is pure and strict: the file is
 * written by people and agents, so every field is checked and anything odd is refused with a
 * message that says what to fix. `.claude/launch.json` is read when ours is absent.
 */
import * as path from 'node:path';
import { localRepoAccess, type RepoAccess } from '../remote/repoAccess.js';

export const LAUNCH_FILES = ['.flexcrew/launch.json', '.claude/launch.json'] as const;
export const LAUNCH_LIMITS = { fileBytes: 64_000, configurations: 20, args: 50, argChars: 2_000, envVars: 50, envChars: 4_000 } as const;

export interface LaunchConfiguration {
  name: string;
  /** Program to run (looked up on PATH inside the project). */
  command: string;
  args: string[];
  /** A fixed port, or `auto` to let FlexCrew pick a free one. */
  port: number | 'auto';
  /** Folder to start in, relative to the project (default: the project). */
  cwd: string;
  env: Record<string, string>;
  /** Page to open; `{port}` is replaced. Default `http://localhost:{port}`. */
  url: string;
  /** After edits, the agent reloads and checks the page (default on). */
  autoVerify: boolean;
}

export class LaunchConfigError extends Error {}

const NAME = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,63}$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
/** Variables that change how programs are loaded; a launch file must not set them. */
// Case-insensitive: Windows variable names are. The second group is what changes how a program or Git starts.
const REFUSED_ENV = /^(?:LD_|DYLD_|GIT_|NPM_CONFIG_|YARN_|PIP_|BUNDLE_|CARGO_|RUSTC|GEM_|COMPOSER_|PYTHON|PERL5|RUBY|JAVA_|XDG_|SSL_|CURL_|REQUESTS_)|^(?:NODE_OPTIONS|NODE_PATH|NODE_EXTRA_CA_CERTS|NODE_TLS_REJECT_UNAUTHORIZED|PATH|PATHEXT|COMSPEC|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|TMPDIR|TEMP|TMP|SHELL|ZDOTDIR|BASH_ENV|ENV|ELECTRON_RUN_AS_NODE|HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NO_PROXY|GOFLAGS|GOPROXY|GOPATH|SSH_ASKPASS|SSH_AUTH_SOCK|PORT)$/i;

function text(value: unknown, what: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0')) throw new LaunchConfigError(`${what} must be text of at most ${max} characters.`);
  return value;
}

function previewUrl(value: unknown, name: string): string {
  if (value === undefined) return 'http://localhost:{port}';
  const raw = text(value, `"url" of "${name}"`, 500);
  let parsed: URL;
  try {
    parsed = new URL(raw.split('{port}').join('80'));
  } catch {
    throw new LaunchConfigError(`"url" of "${name}" is not a valid address.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new LaunchConfigError(`"url" of "${name}" must start with http:// or https://.`);
  const host = parsed.hostname;
  // A preview is a server on this machine; anything else is a job for the browser, not for launch.json.
  if (!(host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost'))) throw new LaunchConfigError(`"url" of "${name}" must be a localhost address.`);
  if (parsed.username || parsed.password) throw new LaunchConfigError(`"url" of "${name}" must not contain a user name or password.`);
  return raw;
}

function configuration(value: unknown): LaunchConfiguration {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new LaunchConfigError('Each configuration must be an object.');
  const raw = value as Record<string, unknown>;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!NAME.test(name)) throw new LaunchConfigError('Each configuration needs a "name" (letters, digits, spaces, . _ -; at most 64 characters).');
  // `runtimeExecutable` / `runtimeArgs` are the names other tools use for the same fields.
  const command = text(raw.command ?? raw.runtimeExecutable, `"command" of "${name}"`, 500).trim();
  const rawArgs = raw.args ?? raw.runtimeArgs ?? [];
  if (!Array.isArray(rawArgs) || rawArgs.length > LAUNCH_LIMITS.args) throw new LaunchConfigError(`"args" of "${name}" must be a list of at most ${LAUNCH_LIMITS.args} items.`);
  const args = rawArgs.map(arg => {
    if (typeof arg !== 'string' || arg.length > LAUNCH_LIMITS.argChars || arg.includes('\0')) throw new LaunchConfigError(`Every item of "args" of "${name}" must be text.`);
    return arg;
  });
  let port: number | 'auto' = 'auto';
  if (raw.port !== undefined && raw.port !== 'auto') {
    if (typeof raw.port !== 'number' || !Number.isInteger(raw.port) || raw.port < 1024 || raw.port > 65535) throw new LaunchConfigError(`"port" of "${name}" must be "auto" or a number from 1024 to 65535.`);
    port = raw.port;
  }
  const cwd = raw.cwd === undefined ? '.' : text(raw.cwd, `"cwd" of "${name}"`, 500);
  if (path.isAbsolute(cwd) || cwd.split(/[\\/]/).includes('..')) throw new LaunchConfigError(`"cwd" of "${name}" must be a folder inside the project.`);
  const env: Record<string, string> = {};
  if (raw.env !== undefined) {
    if (!raw.env || typeof raw.env !== 'object' || Array.isArray(raw.env)) throw new LaunchConfigError(`"env" of "${name}" must be an object.`);
    const entries = Object.entries(raw.env as Record<string, unknown>);
    if (entries.length > LAUNCH_LIMITS.envVars) throw new LaunchConfigError(`"env" of "${name}" has too many variables.`);
    for (const [key, entry] of entries) {
      if (!ENV_NAME.test(key) || REFUSED_ENV.test(key)) throw new LaunchConfigError(`"env" of "${name}" may not set ${key}.`);
      if (typeof entry !== 'string' || entry.length > LAUNCH_LIMITS.envChars || entry.includes('\0')) throw new LaunchConfigError(`"env.${key}" of "${name}" must be text.`);
      env[key] = entry;
    }
  }
  if (raw.autoVerify !== undefined && typeof raw.autoVerify !== 'boolean') throw new LaunchConfigError(`"autoVerify" of "${name}" must be true or false.`);
  return { name, command, args, port, cwd, env, url: previewUrl(raw.url, name), autoVerify: raw.autoVerify !== false };
}

/** Parse the text of a launch file. Throws `LaunchConfigError` with a message for the user. */
export function parseLaunchConfig(source: string): LaunchConfiguration[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new LaunchConfigError('launch.json is not valid JSON.');
  }
  const list = parsed && typeof parsed === 'object' ? (parsed as { configurations?: unknown }).configurations : undefined;
  if (!Array.isArray(list) || list.length === 0) throw new LaunchConfigError('launch.json needs a "configurations" list with at least one entry.');
  if (list.length > LAUNCH_LIMITS.configurations) throw new LaunchConfigError(`launch.json may hold at most ${LAUNCH_LIMITS.configurations} configurations.`);
  const configurations = list.map(configuration);
  const names = new Set(configurations.map(entry => entry.name.toLowerCase()));
  if (names.size !== configurations.length) throw new LaunchConfigError('Two configurations have the same name.');
  return configurations;
}

export interface LoadedLaunchConfig {
  /** Project-relative path of the file that was read. */
  file: string;
  configurations: LaunchConfiguration[];
}

/** Read the project's launch file; null when it has none. A symlinked file is refused. */
export function readLaunchConfig(projectRoot: string, access: RepoAccess = localRepoAccess): LoadedLaunchConfig | null {
  for (const file of LAUNCH_FILES) {
    const full = access.path.join(projectRoot, file);
    const kind = access.kindOf(full);
    if (kind === null) continue;
    if (kind !== 'file') throw new LaunchConfigError(`${file} must be a regular file.`);
    if (access.sizeOf(full) > LAUNCH_LIMITS.fileBytes) throw new LaunchConfigError(`${file} is too large.`);
    return { file, configurations: parseLaunchConfig(access.readFile(full).toString('utf8')) };
  }
  return null;
}

/** The folder a configuration starts in; refused when it leaves the project (also through a symlink). */
export function resolveLaunchCwd(projectRoot: string, cwd: string, access: RepoAccess = localRepoAccess): string {
  const root = access.realpath(projectRoot);
  let resolved: string;
  try {
    resolved = access.realpath(access.path.resolve(root, cwd));
  } catch {
    throw new LaunchConfigError(`The folder "${cwd}" does not exist in the project.`);
  }
  if (resolved !== root && !resolved.startsWith(root + access.path.sep)) throw new LaunchConfigError(`The folder "${cwd}" is outside the project.`);
  if (access.kindOf(resolved) !== 'directory') throw new LaunchConfigError(`"${cwd}" is not a folder.`);
  return resolved;
}

export interface LaunchTestCommand {
  name: string;
  /** The whole command line, shown to the user in the approval exactly as it will run. */
  command: string;
  /**
   * How to run one test on its own, when the runner is not one FlexCrew knows: the same line with
   * `{name}` where the test's name goes (it is quoted for the shell). Shown only in the Tests pane.
   */
  filter?: string;
}

/** Test commands of a launch file (`"tests": [{ "name", "command" }]`); a file without them has none. */
export function parseTestCommands(source: string): LaunchTestCommand[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new LaunchConfigError('launch.json is not valid JSON.');
  }
  const list = parsed && typeof parsed === 'object' ? (parsed as { tests?: unknown }).tests : undefined;
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > LAUNCH_LIMITS.configurations) throw new LaunchConfigError(`"tests" must be a list of at most ${LAUNCH_LIMITS.configurations} entries.`);
  const tests = list.map(entry => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new LaunchConfigError('Each test must be an object with a "name" and a "command".');
    const raw = entry as Record<string, unknown>;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!NAME.test(name)) throw new LaunchConfigError('Each test needs a "name" (letters, digits, spaces, . _ -; at most 64 characters).');
    const command = text(raw.command, `"command" of test "${name}"`, LAUNCH_LIMITS.argChars).trim();
    if (raw.filter === undefined) return { name, command };
    const filter = text(raw.filter, `"filter" of test "${name}"`, LAUNCH_LIMITS.argChars).trim();
    if (!filter.includes('{name}')) throw new LaunchConfigError(`"filter" of test "${name}" must contain {name}, where the test's name goes.`);
    return { name, command, filter };
  });
  if (new Set(tests.map(test => test.name.toLowerCase())).size !== tests.length) throw new LaunchConfigError('Two tests have the same name.');
  return tests;
}

/** The project's test commands from the first launch file that exists; none when there is no file. Same file rules as `readLaunchConfig`. */
export function readTestCommands(projectRoot: string, access: RepoAccess = localRepoAccess): LaunchTestCommand[] {
  for (const file of LAUNCH_FILES) {
    const full = access.path.join(projectRoot, file);
    const kind = access.kindOf(full);
    if (kind === null) continue;
    if (kind !== 'file') throw new LaunchConfigError(`${file} must be a regular file.`);
    if (access.sizeOf(full) > LAUNCH_LIMITS.fileBytes) throw new LaunchConfigError(`${file} is too large.`);
    return parseTestCommands(access.readFile(full).toString('utf8'));
  }
  return [];
}
