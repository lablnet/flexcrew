import { describe, it, expect } from 'vitest';
import { evaluatePermission } from '../../../src/services/permissionRules.js';

describe('evaluatePermission', () => {
  it('denies when deny pattern matches', () => {
    const decision = evaluatePermission('shell', 'rm -rf node_modules', {
      deny: { shell: ['rm -rf*'] },
    });
    expect(decision).toBe('deny');
  });

  it('allows when allow rule is true', () => {
    const decision = evaluatePermission('file_edit', 'src/foo.ts', {
      allow: { file_edit: true },
    });
    expect(decision).toBe('allow');
  });

  it('allows shell commands matching allow patterns', () => {
    const decision = evaluatePermission('shell', 'pnpm test --run', {
      allow: { shell: ['pnpm test*'] },
    });
    expect(decision).toBe('allow');
  });

  it('asks when no rule matches', () => {
    const decision = evaluatePermission('shell', 'unknown-command', {});
    expect(decision).toBe('ask');
  });
});