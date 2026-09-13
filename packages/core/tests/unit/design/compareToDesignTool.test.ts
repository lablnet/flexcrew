import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoreTool } from '../../../src/tools/base.js';
import { CompareToDesignTool } from '../../../src/tools/design/compareToDesign.js';
import { Workspace } from '../../../src/workspace/Workspace.js';
import { setGlobalApprovalHandler } from '../../../src/services/agent/approval.js';
import { getBrowserAccessPolicy } from '../../../src/services/browser/background/bridge.js';
import { setDesignComparer } from '../../../src/services/design/compareBridge.js';
import { parseChatCard, chatCardBlockIn } from '../../../src/services/cards/chatCards.js';
import { parseDesignCompareCard } from '../../../src/services/design/compareCard.js';
import { readRoutes } from '../../../src/services/design/designRoutes.js';
import { createEmptyDesignDocument } from '../../../src/types/design.js';
import { previewPromptNote } from '../../../src/services/preview/autoVerify.js';
import type { DesignCompareRequest } from '../../../src/types/designComparer.js';

let root: string;
let requests: DesignCompareRequest[];
let asked: string[];
const tool = new CompareToDesignTool();
const call = (input: Record<string, unknown>) => tool.invoke(input as never) as Promise<unknown>;

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'compare-')));
  CoreTool.setWorkspace(new Workspace(root));
  const doc = createEmptyDesignDocument('Shop');
  doc.artboards[0]!.name = 'Home';
  const dir = path.join(root, '.flexcrew', 'design-handoff', 'design-1');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'design.json'), JSON.stringify(doc));
  requests = [];
  asked = [];
  setDesignComparer({
    async compare(request) {
      requests.push(request);
      return {
        id: '0123456789abcdef',
        comparison: { width: request.width, height: request.height, differing: 0.12, regions: [{ x: 0, y: 0, width: 32, height: 16, designColor: '#ffffff', buildColor: '#000000', delta: 200 }], moreRegions: 0 },
        designImage: 'data:image/jpeg;base64,AAAA', buildImage: 'data:image/jpeg;base64,BBBB',
      };
    },
  });
  setGlobalApprovalHandler(async (_type, details) => { asked.push(details); return [true, '', false]; });
  getBrowserAccessPolicy().forget('default');
});
afterEach(() => {
  setDesignComparer(null);
  setGlobalApprovalHandler(null);
  fs.rmSync(root, { recursive: true, force: true });
});

describe('compare_to_design', () => {
  it('renders the screen at its size, asks about the local page, returns both pictures and a valid card, and remembers the route', async () => {
    const result = await call({ screen: 'home', url: 'http://localhost:5173/shop' }) as Array<{ type: string; text?: string }>;
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ width: 1440, height: 900, previewUrl: 'http://localhost:5173/shop' });
    expect(requests[0]!.designHtml).toContain('data-screen');
    expect(asked).toHaveLength(1);
    expect(result.map(part => part.type)).toEqual(['text', 'image_url', 'image_url']);
    const text = result[0]!.text!;
    expect(text).toContain('12% of the 1440×900');
    const block = chatCardBlockIn(text)!;
    const card = parseChatCard('flexcrew-card', block.slice('```flexcrew-card\n'.length, -4))!;
    expect(card.type).toBe('design-compare');
    expect(parseDesignCompareCard(card.data)).toMatchObject({ id: '0123456789abcdef', screen: 'Home', regions: [{ buildColor: '#000000' }] });
    expect(readRoutes(path.join(root, '.flexcrew', 'design-handoff', 'design-1'))).toEqual({ Home: '/shop' });
  });

  it('asks which page shows the screen the first time, and needs no address once it is remembered and a preview runs', async () => {
    const first = String(await call({ screen: 'Home' }));
    expect(first).toContain('Which page shows "Home"');
    expect(requests).toHaveLength(0);
  });

  it('refuses a page that is not on this computer, an unknown screen and a missing package, and stays quiet without a host', async () => {
    expect(String(await call({ url: 'http://93.184.216.34/' }))).toContain('running on this computer');
    expect(String(await call({ screen: 'Nope', url: 'http://localhost:1/' }))).toContain('no screen named "Nope"');
    expect(String(await call({ package: 'other', url: 'http://localhost:1/' }))).toContain('No design handoff package named "other"');
    setDesignComparer(null);
    expect(String(await call({ url: 'http://localhost:1/' }))).toContain('needs the FlexCrew desktop app');
    expect(requests).toHaveLength(0);
  });

  it('loads nothing when the user denies the page, and says what went wrong when the host fails', async () => {
    setGlobalApprovalHandler(async () => [false, 'no', false]);
    expect(String(await call({ url: 'http://localhost:5173/' }))).toContain('[DENIED BY USER]');
    expect(requests).toHaveLength(0);
    setGlobalApprovalHandler(async () => [true, '', false]);
    getBrowserAccessPolicy().forget('default');
    setDesignComparer({ compare: async () => { throw new Error('the page did not load'); } });
    expect(String(await call({ url: 'http://localhost:5173/' }))).toContain('[ERROR] the page did not load');
  });
});

describe('compare_to_design all_screens', () => {
  it('needs a running preview first and compares nothing without one', async () => {
    expect(String(await call({ all_screens: true }))).toContain('Start the preview with preview_start');
    expect(requests).toHaveLength(0);
  });
});

describe('design card and auto-verify note', () => {
  it('rejects cards that do not validate', () => {
    for (const bad of [null, {}, { id: 'x' }, { id: '0123456789abcdef', width: 10, height: 10, differing: 2, regions: [], moreRegions: 0 }, { id: '0123456789abcdef', width: 10, height: 10, differing: 0.1, moreRegions: 0, regions: [{ x: 0, y: 0, width: 1, height: 1, designColor: 'red', buildColor: '#000000', delta: 1 }] }]) {
      expect(parseDesignCompareCard(bad)).toBeNull();
    }
  });
  it('mentions compare_to_design only for a project with a design handoff', () => {
    const info = { name: 'web', owner: 'c', port: 1, url: 'http://localhost:1', running: true, autoVerify: true, startedAt: 0 };
    expect(previewPromptNote([info])).not.toContain('compare_to_design');
    expect(previewPromptNote([info], true)).toContain('compare_to_design');
    // It asks for one check at the end of the edits, covering every remembered screen.
    expect(previewPromptNote([info], true)).toContain('all_screens: true');
  });
});

describe('a design.json that is not a design', () => {
  it('is refused with a message instead of reaching the comparison', async () => {
    const dir = path.join(root, '.flexcrew', 'design-handoff', 'design-1');
    for (const bad of [{ artboards: [{ id: 'a', name: 'Home' }] }, { artboards: [{ id: 'a', name: 'Home', width: 'wide', height: 900, elements: [] }] }, { artboards: [{ id: 'a', name: 'Home', width: 1e9, height: 900, elements: [] }] }]) {
      fs.writeFileSync(path.join(dir, 'design.json'), JSON.stringify(bad));
      expect(String(await call({ url: 'http://localhost:5173/' }))).toContain('design.json cannot be read');
    }
    expect(requests).toHaveLength(0);
  });
});
