import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DesignCanvasStore } from '../../../src/services/design/designCanvasStore.js';
import { DiagramStore } from '../../../src/services/diagram/diagramStore.js';

const root = () => fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-scoped-'));
const tick = () => new Promise((r) => setTimeout(r, 5));

describe('scoped canvas stores', () => {
  it('two interleaved design calls each see their own chat, whatever the default is', async () => {
    const dir = root();
    DesignCanvasStore.setContext(dir, 'default-chat');
    const rename = (session: string, name: string) =>
      DesignCanvasStore.run(dir, session, async () => {
        const doc = DesignCanvasStore.load();
        await tick();
        DesignCanvasStore.save({ ...doc, name });
        await tick();
        return DesignCanvasStore.load().name;
      });
    const [a, b] = await Promise.all([rename('chat-a', 'Alpha'), rename('chat-b', 'Beta')]);
    expect([a, b]).toEqual(['Alpha', 'Beta']);
    expect(DesignCanvasStore.loadForSession(dir, 'chat-a').name).toBe('Alpha');
    expect(DesignCanvasStore.loadForSession(dir, 'chat-b').name).toBe('Beta');
    expect(DesignCanvasStore.load().name).not.toBe('Alpha');
    DesignCanvasStore.clearContext();
  });

  it('two interleaved diagram calls each write their own chat', async () => {
    const dir = root();
    const write = (session: string) =>
      DiagramStore.run(dir, session, async () => {
        const doc = DiagramStore.load();
        await tick();
        DiagramStore.save(doc);
        return DiagramStore.getSessionStoreRoot();
      });
    const roots = await Promise.all([write('d-a'), write('d-b')]);
    expect(roots[0]).toBe(path.resolve(dir));
    expect(DiagramStore.loadForSession(dir, 'd-a')).toBeTruthy();
    expect(() => DiagramStore.load()).toThrow(/not configured/);
  });
});
