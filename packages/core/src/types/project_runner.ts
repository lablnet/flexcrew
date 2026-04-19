export type PackageManager = 'pnpm' | 'yarn' | 'npm' | 'bun';

export interface PackageScripts {
  manager: PackageManager;
  scripts: Record<string, string>;
}