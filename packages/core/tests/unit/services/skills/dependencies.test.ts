import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { dependencyProbe } from '../../../../src/services/skills/SkillDependencies.js';

/** Execute the generated probe to validate its Python semantics, not just its source text. */
function probe(requirements: Parameters<typeof dependencyProbe>[0]) {
  return spawnSync('python3', ['-c', dependencyProbe(requirements)!], { encoding: 'utf8' });
}

describe('VM dependency alternatives', () => {
  it('accepts one complete alternative without requiring unavailable optional backends', () => {
    const result = probe({ python: [], binaries: [], anyOf: [
      { python: ['flexcrew-nonexistent-test-package'], binaries: [] },
      { python: [], binaries: ['python3'] },
    ] });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
  });

  it('fails clearly when none of the alternatives is installed', () => {
    const result = probe({ python: [], binaries: [], anyOf: [
      { python: ['flexcrew-nonexistent-test-package'], binaries: [] },
      { python: [], binaries: ['flexcrew-nonexistent-test-binary'] },
    ] });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('one complete alternative required');
  });

  it('still requires mandatory dependencies when an alternative is available', () => {
    const result = probe({ python: [], binaries: ['flexcrew-nonexistent-test-binary'], anyOf: [
      { python: [], binaries: ['python3'] },
    ] });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('system binary: flexcrew-nonexistent-test-binary');
  });
});
