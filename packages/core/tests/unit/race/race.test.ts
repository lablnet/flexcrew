import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChatModelStore, enabledModelChoices, isChatModelId, withChatModel } from '../../../src/services/settings/chatModel.js';
import { RaceError, RaceStore, RACE_LIMITS, chatsToArchive, raceCapacityProblem, raceCostNotice, validateRaceRequest, type RaceGroup } from '../../../src/services/race/raceGroup.js';
import type { AppSettings } from '../../../src/services/settings/types.js';
import type { AgentConfig } from '../../../src/types/core.js';

const settings = {
  defaultProvider: 'openai',
  providers: [
    { id: 'openai', model: 'gpt-a', enabledModels: ['gpt-a', 'gpt-b'], modelNames: { 'gpt-b': 'GPT B' }, modelContextWindows: { 'gpt-b': 50_000 } },
    { id: 'anthropic', model: 'claude-x' },
    { id: 'ollama', model: 'llama', enabledModels: [] },
    { id: 'claude-cli', model: 'default' },
  ],
  preferences: { contextWindow: null, supervisorEnabled: true },
} as unknown as AppSettings;
const config = { model: 'openai:gpt-a', contextWindow: 128_000, supervisorEnabled: true } as AgentConfig;

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-race-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('a chat\'s own model', () => {
  it('lists enabled models across providers, without disabled providers or local CLI agents', () => {
    expect(enabledModelChoices(settings)).toEqual([
      { id: 'openai:gpt-a', label: 'gpt-a' }, { id: 'openai:gpt-b', label: 'GPT B' }, { id: 'anthropic:claude-x', label: 'claude-x' },
    ]);
  });
  it('uses the chat\'s model with its own context window, and follows the default otherwise', () => {
    expect(withChatModel(config, settings, 'openai:gpt-b')).toMatchObject({ model: 'openai:gpt-b', contextWindow: 50_000 });
    expect(withChatModel(config, settings, 'anthropic:claude-x').model).toBe('anthropic:claude-x');
    for (const none of [undefined, 'openai:gpt-a', 'openai:removed', 'ollama:llama', 'claude-cli:default', 'nonsense']) expect(withChatModel(config, settings, none)).toBe(config);
  });
  it('stores a model per chat and ignores a damaged file', () => {
    const store = new ChatModelStore(path.join(dir, 'nested', 'models.json'));
    expect(store.get('code-1')).toBeUndefined();
    store.set('code-1', 'openai:gpt-b');
    expect(new ChatModelStore(path.join(dir, 'nested', 'models.json')).get('code-1')).toBe('openai:gpt-b');
    expect(() => store.set('code-1', 'no provider')).toThrow();
    store.remove('code-1');
    expect(store.get('code-1')).toBeUndefined();
    fs.writeFileSync(path.join(dir, 'nested', 'models.json'), '{"__proto__":"openai:x","code-2":5,"code-3":"openai:ok"');
    expect(store.get('code-3')).toBeUndefined();
    fs.writeFileSync(path.join(dir, 'nested', 'models.json'), '{"code-2":5,"code-3":"openai:ok"}');
    expect([store.get('code-2'), store.get('code-3')]).toEqual([undefined, 'openai:ok']);
    expect(isChatModelId('openai:gpt 4')).toBe(false);
  });
});

describe('race rules', () => {
  const available = ['openai:a', 'openai:b', 'anthropic:c', 'google:d', 'ollama:e'];
  it('accepts two to four different enabled models and a task in words', () => {
    expect(validateRaceRequest({ models: ['openai:a', 'openai:b', 'openai:a'], prompt: ' add a test ' }, available)).toEqual({ models: ['openai:a', 'openai:b'], prompt: 'add a test' });
  });
  it.each([
    [{ models: ['openai:a', 'openai:b'], prompt: ' ' }, /task/],
    [{ models: ['openai:a', 'openai:b'], prompt: '/clear' }, /not a command/],
    [{ models: ['openai:a', 'openai:b'], prompt: 'x'.repeat(RACE_LIMITS.promptChars + 1) }, /under/],
    [{ models: ['openai:a', 'openai:a'], prompt: 'x' }, /at least 2/],
    [{ models: available, prompt: 'x' }, /at most 4/],
    [{ models: ['openai:a', 'openai:zzz'], prompt: 'x' }, /not enabled/],
    [{ models: 'openai:a', prompt: 'x' }, /Choose/],
    [{ models: ['openai:a', 5], prompt: 'x' }, /Choose/],
  ])('refuses %j', (input, message) => {
    expect(() => validateRaceRequest(input, available)).toThrow(message);
  });
  it('counts every candidate toward the running-chat cap', () => {
    expect(raceCapacityProblem(3, 0, 3)).toBeNull();
    expect(raceCapacityProblem(3, 0, 2)).toContain('Maximum running chats');
    expect(raceCapacityProblem(2, 2, 3)).toContain('2 chats are already working');
    expect(raceCostNotice(3)).toContain('paid for 3 times');
  });
  it('keeps one and archives the rest, only within the race', () => {
    const group: RaceGroup = { id: 'r1', prompt: 'p', createdAt: 't', folder: '/p', candidates: [{ sessionName: 'a', model: 'm1' }, { sessionName: 'b', model: 'm2' }, { sessionName: 'c', model: 'm3' }] };
    expect(chatsToArchive(group, 'b')).toEqual(['a', 'c']);
    expect(() => chatsToArchive(group, 'other')).toThrow(RaceError);
  });
  it('stores recent races, newest first, bounded', () => {
    const store = new RaceStore(path.join(dir, 'races.json'));
    expect(store.list()).toEqual([]);
    for (let index = 0; index < RACE_LIMITS.groups + 3; index++) store.save({ id: `r${index}`, prompt: 'p', createdAt: 't', folder: '/p', candidates: [{ sessionName: `a${index}`, model: 'm' }, { sessionName: `b${index}`, model: 'n' }] });
    expect(store.list()).toHaveLength(RACE_LIMITS.groups);
    expect(store.list()[0]!.id).toBe(`r${RACE_LIMITS.groups + 2}`);
    expect(store.ofChat(`b${RACE_LIMITS.groups + 2}`)?.id).toBe(`r${RACE_LIMITS.groups + 2}`);
    store.save({ ...store.get('r10')!, kept: 'a10' });
    expect(store.list()[0]).toMatchObject({ id: 'r10', kept: 'a10' });
    fs.writeFileSync(path.join(dir, 'races.json'), '[{"id":1},null]');
    expect(store.list()).toEqual([]);
  });
});
