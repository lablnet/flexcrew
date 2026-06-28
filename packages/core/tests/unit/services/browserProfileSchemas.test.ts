import { describe, expect, it } from 'vitest';
import {
  BrowserImportFileRequestSchema,
  BrowserImportRequestSchema,
  BrowserProfileSchema,
} from '../../../src/types/browserProfiles.js';

const importRequest = (profileId: string, targetProfileId = 'default') =>
  BrowserImportRequestSchema.safeParse({ vendor: 'chrome', profileId, targetProfileId });

describe('browser profile schemas', () => {
  it('accepts only conservative internal profile ids', () => {
    const profile = (id: string) =>
      BrowserProfileSchema.safeParse({ id, name: 'P', persistent: true, createdAt: 0, lastUsedAt: 0 });
    for (const id of ['default', 'isolated', 'prof_0a1b2c3d4e5f', 'A-b_9']) {
      expect(profile(id).success).toBe(true);
    }
    for (const id of ['', '../x', 'a/b', 'a b', 'x'.repeat(65), 'persist:x']) {
      expect(profile(id).success).toBe(false);
    }
    expect(importRequest('Default', '../evil').success).toBe(false);
    expect(
      BrowserImportFileRequestSchema.safeParse({ kind: 'cookies-file', targetProfileId: 'a\\b', content: 'x' })
        .success
    ).toBe(false);
    expect(
      BrowserImportFileRequestSchema.safeParse({ kind: 'cookies-file', targetProfileId: 'prof_1', content: 'x' })
        .success
    ).toBe(true);
  });

  it('accepts real source-browser profile folders and rejects path tricks', () => {
    for (const id of ['Default', 'Profile 1', 'abcd1234.default-release', 'Guest Profile']) {
      expect(importRequest(id).success).toBe(true);
    }
    for (const id of ['', '..', '../Default', 'a/b', 'a\\b', 'C:', 'x\0y', 'x'.repeat(201)]) {
      expect(importRequest(id).success).toBe(false);
    }
  });
});

describe('SourceBrowserProfileIdSchema edge cases', () => {
  it('rejects "." and whitespace-only ids', async () => {
    const { SourceBrowserProfileIdSchema } = await import('../../../src/types/browserProfiles.js');
    for (const bad of ['.', ' ', '   ', '\t']) expect(SourceBrowserProfileIdSchema.safeParse(bad).success).toBe(false);
    expect(SourceBrowserProfileIdSchema.safeParse('Profile 1').success).toBe(true);
  });
});
