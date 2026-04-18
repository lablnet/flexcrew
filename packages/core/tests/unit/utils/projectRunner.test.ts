import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  buildPackageScriptCommand,
  detectPackageManager,
  readPackageScripts,
} from '../../../src/utils/projectRunner.js';

describe('projectRunner', () => {
  it('detects pnpm from lockfile', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-pm-'));
    fs.writeFileSync(path.join(dir, 'package.json'), '{}');
    fs.writeFileSync(path.join(dir, 'pnpm-lock.yaml'), '');
    expect(detectPackageManager(dir)).toBe('pnpm');
  });

  it('reads package scripts', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-scripts-'));
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ scripts: { dev: 'vite', test: 'vitest run' } }),
    );
    const pkg = readPackageScripts(dir);
    expect(pkg?.scripts.dev).toBe('vite');
    expect(buildPackageScriptCommand('pnpm', 'dev')).toBe('pnpm run dev');
  });
});