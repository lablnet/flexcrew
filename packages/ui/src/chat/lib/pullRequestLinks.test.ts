import { describe, expect, it } from 'vitest';
import { isBareLink, pullRequestChip } from './pullRequestLinks.js';

describe('pull request links in messages', () => {
  it('names a pull request from its address, with what the host knows', () => {
    const href = 'https://github.com/SkywolfInc/Skywolf/pull/1144';
    expect(pullRequestChip(href, null)).toEqual({ href, name: 'SkywolfInc/Skywolf#1144', title: '', state: null, label: 'Pull request SkywolfInc/Skywolf#1144' });
    const chip = pullRequestChip(href, { state: 'merged', title: 'feat(mcp): add   the server\nand tools ' + 'x'.repeat(80) })!;
    expect(chip.state).toBe('merged');
    expect(chip.title.length).toBeLessThanOrEqual(60);
    expect(chip.title.startsWith('feat(mcp): add the server and tools')).toBe(true);
    expect(chip.label.startsWith('Merged pull request SkywolfInc/Skywolf#1144: feat(mcp)')).toBe(true);
    expect(pullRequestChip('https://gitlab.com/g/app/-/merge_requests/7', null)?.name).toBe('g/app#7');
  });

  it('leaves other links alone', () => {
    for (const href of [undefined, '', 'https://github.com/a/b', 'https://github.com/a/b/issues/1', 'http://github.com/a/b/pull/1', 'mailto:x@y.z']) expect(pullRequestChip(href, null)).toBeNull();
  });

  it('replaces only text that is the address itself', () => {
    expect(isBareLink('https://github.com/a/b/pull/1', 'https://github.com/a/b/pull/1')).toBe(true);
    expect(isBareLink('https://github.com/a/b/pull/1', 'github.com/a/b/pull/1')).toBe(true);
    expect(isBareLink('https://github.com/a/b/pull/1', 'the login change')).toBe(false);
    expect(isBareLink(undefined, 'x')).toBe(false);
  });
});
