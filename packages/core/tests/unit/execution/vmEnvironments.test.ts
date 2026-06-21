import { describe, expect, it } from 'vitest';
import { preferencesSchema } from '../../../src/services/settings/preferences.js';
import { activeVmEnvironment, listVmEnvironments, vmEnvironmentProfileSchema } from '../../../src/services/settings/vmEnvironments.js';

const profile = (id: string, name: string, provider: 'native' | 'docker' | 'lima' = 'native') => vmEnvironmentProfileSchema.parse({ id, name, provider });

describe('saved VM environments', () => {
  it('preserves existing single-provider configuration without an implicit write', () => {
    const preferences = preferencesSchema.parse({ vmProvider: 'docker', vmDockerImage: 'example/python:1', vmEnvironment: ['EXAMPLE=old'] });
    expect(listVmEnvironments(preferences)).toEqual([expect.objectContaining({ id: 'default', provider: 'docker', image: 'example/python:1', environment: ['EXAMPLE=old'] })]);
    expect(preferences.vmEnvironments).toEqual([]);
  });

  it('selects one saved environment without leaking values from another or legacy settings', () => {
    const native = profile('native', 'Native');
    const docker = { ...profile('docker', 'Python', 'docker'), image: 'example/python:2', environment: ['EXAMPLE=docker'] };
    const preferences = preferencesSchema.parse({ vmProvider: 'lima', vmEnvironments: [native, docker], vmActiveEnvironmentId: 'docker' });
    expect(activeVmEnvironment(preferences)).toEqual(docker);
    expect(activeVmEnvironment({ ...preferences, vmActiveEnvironmentId: 'native' }).environment).toEqual([]);
  });

  it('rejects deleting the active environment or ambiguous identities', () => {
    const native = profile('one', 'Native');
    expect(preferencesSchema.safeParse({ vmEnvironments: [native], vmActiveEnvironmentId: 'missing' }).success).toBe(false);
    expect(preferencesSchema.safeParse({ vmEnvironments: [native, { ...native, name: 'Other' }], vmActiveEnvironmentId: 'one' }).success).toBe(false);
    expect(preferencesSchema.safeParse({ vmEnvironments: [native, profile('two', 'native')], vmActiveEnvironmentId: 'one' }).success).toBe(false);
  });

  it('validates every saved profile including inactive native image sources', () => {
    const native = profile('one', 'Native');
    const invalid = { ...profile('two', 'Other'), releaseUrl: 'http://untrusted.example/image' };
    expect(preferencesSchema.safeParse({ vmEnvironments: [native, invalid], vmActiveEnvironmentId: 'one' }).success).toBe(false);
    expect(vmEnvironmentProfileSchema.safeParse({ ...native, environment: ['BROKEN'] }).success).toBe(false);
  });

  it('does not silently choose a different profile for a corrupt active ID', () => {
    const preferences = preferencesSchema.parse({ vmEnvironments: [profile('one', 'Native')], vmActiveEnvironmentId: 'one' });
    expect(() => activeVmEnvironment({ ...preferences, vmActiveEnvironmentId: 'missing' })).toThrow('no longer exists');
  });
});
