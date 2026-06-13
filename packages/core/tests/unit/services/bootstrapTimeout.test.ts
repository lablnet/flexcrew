import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { expect, it } from 'vitest';
import { bootstrapAgent } from '../../../src/services/bootstrap/agentBootstrap.js';
import { DEFAULT_AGENT_CONFIG } from '../../../src/agent/constants.js';
import { setProviderCredentialResolver } from '../../../src/llm/credentials.js';
import { resetStorageProvider } from '../../../src/services/storage/factory.js';

it.each([false, true])('boots with a stalled real MCP process (background=%s)', async (backgroundMcp) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-bootstrap-timeout-'));
  const previousHome = process.env.FLEXCREW_HOME;
  const workspace = path.join(directory, 'workspace');
  fs.mkdirSync(path.join(workspace, '.flexcrew'), { recursive: true });
  process.env.FLEXCREW_HOME = path.join(directory, 'home');
  setProviderCredentialResolver(() => ({ configured: true, apiKey: 'fixture-key-not-used-for-requests' }));
  resetStorageProvider();
  // Local Node fixture only. No external package installs, provider calls, or access to saved credentials.
  fs.writeFileSync(path.join(workspace, '.flexcrew', 'mcp.json'), JSON.stringify({ mcpServers: {
    stalled: { command: process.execPath, args: ['-e', "process.stdin.resume(); process.stdin.on('end',()=>process.exit(0)); setInterval(()=>{},1000)"] },
  } }));
  try {
    const started = Date.now();
    const boot = await bootstrapAgent({ ...DEFAULT_AGENT_CONFIG, projectRoot: workspace, model: 'openai:fixture', agentMode: 'chat', role: 'chat', persistHistory: false }, { backgroundMcp });
    expect(Date.now() - started).toBeLessThan(backgroundMcp ? 3000 : 17000);
    expect(boot.agent.role).toBe('chat');
    expect(boot.agent.graph).toBeDefined();
    expect(boot.mcpHost.manager.getTools()).toEqual([]);
    if (!backgroundMcp) expect(boot.mcpHost.manager.getErrors()[0]).toContain('startup timed out');
    await boot.mcpHost.shutdown();
  } finally {
    setProviderCredentialResolver(undefined);
    resetStorageProvider();
    if (previousHome === undefined) delete process.env.FLEXCREW_HOME;
    else process.env.FLEXCREW_HOME = previousHome;
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 20000);
