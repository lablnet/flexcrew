import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HumanMessage } from '@langchain/core/messages';
import { resolveSessionName } from '../../../src/services/session/sessionResolver.js';
import { SessionStore } from '../../../src/services/session/sessionStore.js';
import { AgentConfig } from '../../../src/types/core.js';

describe('resolveSessionName', () => {
  let tmpDir: string;
  const baseConfig: AgentConfig = {
    model: 'anthropic:claude-3-5-sonnet-20241022',
    projectRoot: '',
  };

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-resolver-'));
    baseConfig.projectRoot = tmpDir;
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns resumeName when provided', () => {
    const name = resolveSessionName(baseConfig, { resumeName: 'my-session' });
    expect(name).toBe('my-session');
  });

  it('returns config sessionName by default', () => {
    const name = resolveSessionName({ ...baseConfig, sessionName: 'custom' });
    expect(name).toBe('custom');
  });

  it('falls back to default when no session name is set', () => {
    expect(resolveSessionName(baseConfig)).toBe('default');
  });

  it('continues last session when continueLast is true', () => {
    const store = new SessionStore(tmpDir);
    store.save('last-one', [new HumanMessage({ content: 'x' })]);

    const name = resolveSessionName(baseConfig, { continueLast: true });
    expect(name).toBe('last-one');
  });

  it('prefers resumeName over continueLast', () => {
    const store = new SessionStore(tmpDir);
    store.save('last-one', [new HumanMessage({ content: 'x' })]);

    const name = resolveSessionName(baseConfig, {
      continueLast: true,
      resumeName: 'explicit',
    });
    expect(name).toBe('explicit');
  });
});