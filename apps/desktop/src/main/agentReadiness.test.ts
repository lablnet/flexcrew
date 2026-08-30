import { describe, expect, it } from 'vitest';
import { createReadiness } from './agentReadiness.js';

describe('agent readiness', () => {
  it('runs waiting callbacks once the chat has started, and later ones at once', () => {
    const readiness = createReadiness({ fallbackMs: 1000, setTimer: () => undefined });
    const log: string[] = [];
    readiness.whenReady(() => log.push('a'));
    readiness.whenReady(() => log.push('b'));
    expect(log).toEqual([]);
    readiness.markReady();
    readiness.markReady();
    expect(log).toEqual(['a', 'b']);
    readiness.whenReady(() => log.push('c'));
    expect(log).toEqual(['a', 'b', 'c']);
  });

  it('lets a link through after the fallback time when the chat never starts', () => {
    let fire: () => void = () => undefined;
    const readiness = createReadiness({ fallbackMs: 5000, setTimer: (action, ms) => { expect(ms).toBe(5000); fire = action; } });
    const log: string[] = [];
    readiness.whenReady(() => log.push('link'));
    fire();
    expect(log).toEqual(['link']);
    expect(readiness.isReady()).toBe(true);
  });
});
