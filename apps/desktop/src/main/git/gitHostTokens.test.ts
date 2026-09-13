import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createGitHostTokens, parseTokenKind, tokenKey, validateToken } from './gitHostTokens.js';

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-tokens-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function vault() {
  const secrets = new Map<string, string>();
  return {
    secrets,
    available: () => true,
    put: (secret: string) => { const id = `id${secrets.size + 1}`; secrets.set(id, secret); return id; },
    get: (id?: string) => (id ? secrets.get(id) : undefined),
    remove: (id?: string) => { if (id) secrets.delete(id); },
  };
}

describe('git host tokens', () => {
  it('saves into the vault, keeps only an id in the file, and prefers the saved token over the environment', () => {
    const v = vault();
    const tokens = createGitHostTokens({ file: path.join(dir, 't.json'), vault: v, env: () => ({ BITBUCKET_ACCESS_TOKEN: 'from-env' }) });
    expect(tokens.get('bitbucket-cloud')).toBe('from-env');
    expect(tokens.saved('bitbucket-cloud')).toBe(false);
    tokens.set('bitbucket-cloud', undefined, '  abc123  ');
    expect(tokens.get('bitbucket-cloud')).toBe('abc123');
    expect(tokens.saved('bitbucket-cloud')).toBe(true);
    expect(fs.readFileSync(path.join(dir, 't.json'), 'utf8')).not.toContain('abc123');
    tokens.forget('bitbucket-cloud', undefined);
    expect(tokens.get('bitbucket-cloud')).toBe('from-env');
    expect(v.secrets.size).toBe(0);
  });

  it('refuses empty, spaced and over-long tokens in words', () => {
    for (const bad of [undefined, '', '   ', 'a b', 'a\nb', 'x'.repeat(1025), 5]) expect(() => validateToken(bad)).toThrow();
    expect(validateToken('ok-token')).toBe('ok-token');
  });

  it('keeps a token per host and reads each host\'s environment variable', () => {
    const tokens = createGitHostTokens({ file: path.join(dir, 't.json'), vault: vault(), env: () => ({ BITBUCKET_ACCESS_TOKEN: 'cloud', BITBUCKET_SERVER_TOKEN: 'server', BITBUCKET_SERVER_HOST: 'git.two.example' }) });
    // The environment token belongs to the one server named beside it, not to any host a repository points at.
    expect(tokens.get('bitbucket-server')).toBeUndefined();
    expect(tokens.get('bitbucket-server', 'evil.example')).toBeUndefined();
    tokens.set('bitbucket-server', 'git.one.example', 'mine');
    expect(tokens.get('bitbucket-server', 'git.one.example')).toBe('mine');
    // A token saved for one server is not sent to another: that one falls back to the environment, if it is the confirmed host.
    expect(tokens.get('bitbucket-server', 'git.two.example')).toBe('server');
    expect(tokens.get('bitbucket-cloud')).toBe('cloud');
    expect(() => parseTokenKind('github')).toThrow(/does not use/);
    expect(tokenKey('bitbucket-server', 'GIT.One.Example')).toBe('bitbucket-server:git.one.example');
    for (const bad of [undefined, '', 'a b', 'x/../y', '-x']) expect(() => tokenKey('bitbucket-server', bad)).toThrow();
  });
});
