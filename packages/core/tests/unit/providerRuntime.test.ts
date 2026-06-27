import { afterEach, expect, it, vi } from 'vitest';
import { getStorageProvider, resetStorageProvider } from '../../src/services/storage/factory.js';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { HumanMessage } from '@langchain/core/messages';
import { ConfigManager } from '../../src/config/loader.js';
import { createAgent } from '../../src/agent/factory.js';
import { setProviderCredentialResolver } from '../../src/llm/credentials.js';
import { createChatModel } from '../../src/llm/factory.js';

let home: string;
afterEach(async () => { setProviderCredentialResolver(undefined); await getStorageProvider().close(); vi.unstubAllEnvs(); resetStorageProvider(); if (home) fs.rmSync(home, { recursive: true, force: true }); });

it('switches the live model without replacing conversation state or session identity', () => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-model-runtime-'));
  vi.stubEnv('FLEXCREW_HOME', home);
  setProviderCredentialResolver(() => ({ baseURL: 'http://localhost:11434' }));
  const config = { ...ConfigManager.loadFromEnv(home), model: 'ollama:local:first', sessionName: 'model-test' };
  const agent = createAgent(config);
  agent.context.addMessage(new HumanMessage('Keep this conversation'));
  const context = agent.context;
  const session = agent.sessionName;
  const oldGraph = agent.graph;
  const oldWindow = context.contextWindow;
  const oldOverhead = context.state.toolsTokenOverhead;
  const activate = agent.prepareModelUpdate({ ...agent.config, model: 'ollama:local:second', contextWindow: 32000 });
  expect(agent.config.model).toBe('ollama:local:first');
  expect(agent.graph).toBe(oldGraph);
  expect(context.contextWindow).toBe(oldWindow);
  expect(context.state.toolsTokenOverhead).toBe(oldOverhead);
  activate();
  expect(agent.context).toBe(context);
  expect(agent.context.state.messages[0].content).toBe('Keep this conversation');
  expect(agent.sessionName).toBe(session);
  expect(agent.config.model).toBe('ollama:local:second');
  expect(agent.context.contextWindow).toBe(32000);
  expect(agent.llm.model).toBe('local:second');
  expect(agent.llm.baseUrl).toBe('http://localhost:11434');
  expect(agent.graph).not.toBe(oldGraph);
});

it('passes host credentials to the existing LangChain adapters without persisting them in config', () => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-provider-runtime-'));
  vi.stubEnv('FLEXCREW_HOME', home);
  const config = ConfigManager.loadFromEnv(home);
  setProviderCredentialResolver(provider => ({ apiKey: 'offline-runtime-key', ...(provider === 'compatible' ? { baseURL: 'http://localhost:1234/v1' } : {}) }));
  for (const model of ['openai:test-chat', 'compatible:custom-chat', 'anthropic:test-claude', 'google:gemini-test']) {
    expect(createChatModel({ ...config, model })).toBeDefined();
  }
  expect(JSON.stringify(config)).not.toContain('offline-runtime-key');
});
