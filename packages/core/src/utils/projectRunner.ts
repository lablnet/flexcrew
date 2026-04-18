import * as fs from 'fs';
import * as path from 'path';

export type PackageManager = 'pnpm' | 'yarn' | 'npm' | 'bun';

export interface PackageScripts {
  manager: PackageManager;
  scripts: Record<string, string>;
}

export function detectPackageManager(root: string): PackageManager | null {
  if (fs.existsSync(path.join(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(root, 'yarn.lock'))) return 'yarn';
  if (
    fs.existsSync(path.join(root, 'bun.lockb'))
    || fs.existsSync(path.join(root, 'bun.lock'))
  ) {
    return 'bun';
  }
  if (fs.existsSync(path.join(root, 'package.json'))) return 'npm';
  return null;
}

export function readPackageScripts(root: string): PackageScripts | null {
  const pkgPath = path.join(root, 'package.json');
  if (!fs.existsSync(pkgPath)) return null;

  const manager = detectPackageManager(root) ?? 'npm';
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { scripts?: Record<string, string> };
    return { manager, scripts: pkg.scripts ?? {} };
  } catch {
    return null;
  }
}

export function readMakefileTargets(root: string): string[] {
  const makefile = path.join(root, 'Makefile');
  if (!fs.existsSync(makefile)) return [];

  const content = fs.readFileSync(makefile, 'utf-8');
  const targets: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const match = /^([a-zA-Z0-9_.-]+):(?![?=])/.exec(line.trim());
    if (match && !match[1].startsWith('.')) {
      targets.push(match[1]);
    }
  }
  return targets;
}

export function buildPackageScriptCommand(manager: PackageManager, script: string): string {
  switch (manager) {
    case 'pnpm':
      return `pnpm run ${script}`;
    case 'yarn':
      return `yarn ${script}`;
    case 'bun':
      return `bun run ${script}`;
    default:
      return `npm run ${script}`;
  }
}

export function defaultTestCommand(root: string): string | null {
  const pkg = readPackageScripts(root);
  if (pkg?.scripts.test) {
    return buildPackageScriptCommand(pkg.manager, 'test');
  }
  if (fs.existsSync(path.join(root, 'Cargo.toml'))) return 'cargo test';
  if (fs.existsSync(path.join(root, 'go.mod'))) return 'go test ./...';
  if (fs.existsSync(path.join(root, 'pyproject.toml'))) return 'pytest';
  if (fs.existsSync(path.join(root, 'Makefile'))) return 'make test';
  return null;
}

export function defaultTypecheckCommand(root: string): string | null {
  const pkg = readPackageScripts(root);
  if (pkg?.scripts.typecheck) {
    return buildPackageScriptCommand(pkg.manager, 'typecheck');
  }
  if (fs.existsSync(path.join(root, 'tsconfig.json'))) {
    return 'npx tsc --noEmit';
  }
  if (fs.existsSync(path.join(root, 'pyproject.toml'))) {
    return 'python -m mypy .';
  }
  return null;
}

export function defaultLintCommand(root: string): string | null {
  const pkg = readPackageScripts(root);
  if (pkg?.scripts.lint) {
    return buildPackageScriptCommand(pkg.manager, 'lint');
  }
  if (fs.existsSync(path.join(root, '.eslintrc')) || fs.existsSync(path.join(root, '.eslintrc.cjs'))
    || fs.existsSync(path.join(root, '.eslintrc.json')) || fs.existsSync(path.join(root, 'eslint.config.js'))
    || fs.existsSync(path.join(root, 'eslint.config.mjs'))) {
    return 'npx eslint .';
  }
  return null;
}

export function defaultAuditCommand(root: string): string | null {
  const manager = detectPackageManager(root);
  if (!manager) return null;
  switch (manager) {
    case 'pnpm':
      return 'pnpm audit';
    case 'yarn':
      return 'yarn npm audit';
    case 'bun':
      return 'bun audit';
    default:
      return 'npm audit';
  }
}