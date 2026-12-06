import { describe, expect, it } from 'vitest';
import type { AccessibilityNode, AccessibilityTreeResult, DesktopCaptureResult, DesktopControlBridge } from '../../../src/types/desktopControl.js';
import { parseAll, type PilotCommand } from '../../../src/services/flexPilot/index.js';
import {
  DesktopExecutor,
  DesktopObserver,
  PilotScreen,
  elementLines,
  elementsFromTree,
  pilotFrameView,
} from '../../../src/services/flexPilot/desktop/index.js';
import { ModelPlanner, type PlannerModelRequest } from '../../../src/services/flexPilot/planner/modelPlanner.js';

const signal = new AbortController().signal;

function capture(id = 'shot-1'): DesktopCaptureResult {
  return {
    kind: 'desktop_screenshot',
    screenshot_id: id,
    mimeType: 'image/png',
    dataUrl: 'data:image/png;base64,AA',
    imageWidth: 800,
    imageHeight: 600,
    logicalBounds: { x: 100, y: 50, width: 400, height: 300 },
    scaleFactor: 2,
    targetType: 'window',
    capturedAt: 0,
  };
}

function node(over: Partial<AccessibilityNode>): AccessibilityNode {
  return { refId: 'r', role: 'AXButton', enabled: true, focused: false, actions: [], bounds: { x: 140, y: 70, width: 20, height: 10 }, ...over };
}

function tree(nodes: AccessibilityNode[], truncated = false): AccessibilityTreeResult {
  return { pid: 7, appName: 'Mail', appId: 'com.apple.mail', truncated, nodes };
}

describe('the element table', () => {
  it('numbers the actionable controls inside the screenshot, centred in its pixels', () => {
    const t = elementsFromTree(
      tree([
        node({ refId: 'r1', title: 'Send' }),
        node({ refId: 'r2', role: 'AXStaticText', title: 'Inbox' }),
        node({ refId: 'r3', role: 'AXGroup', description: 'Archive', actions: ['AXPress'], bounds: { x: 300, y: 200, width: 40, height: 20 } }),
        node({ refId: 'r4', title: 'Off screen', bounds: { x: 900, y: 70, width: 20, height: 10 } }),
        node({ refId: 'r5', role: 'AXTextField', title: 'To', enabled: false }),
        node({ refId: 'r6', title: 'No bounds', bounds: undefined }),
      ]),
      capture(),
    );
    expect(t.entries.map((e) => [e.n, e.element.ref, e.centre])).toEqual([
      [1, 'r1', { x: 100, y: 50 }],
      [2, 'r3', { x: 440, y: 320 }],
      [3, 'r5', { x: 100, y: 50 }],
    ]);
    expect(t.table).toBe('shot-1');
    expect(t.get(2)).toMatchObject({ role: 'AXGroup', label: 'Archive', ref: 'r3' });
    expect(t.get(9)).toBeUndefined();
    expect(elementLines(t, { width: 800, height: 600 }, false)).toEqual(['#1 button "Send" @ 100 50', '#2 group "Archive" @ 440 320', '#3 textfield "To" (disabled) @ 100 50']);
    expect(elementLines(t, { width: 800, height: 600 }, true)[1]).toBe('#2 group "Archive" @ 550 533');
  });

  it('never reads a field\'s value and marks a password field', () => {
    const t = elementsFromTree(tree([node({ refId: 's', role: 'AXSecureTextField', title: 'Password', valuePreview: 'hunter2', isSecure: true })]), capture());
    expect(t.get(1)).toEqual({ role: 'AXSecureTextField', title: 'Password', label: undefined, enabled: true, subrole: 'AXSecureTextField', ref: 's', bounds: { x: 80, y: 40, w: 40, h: 20 } });
    expect(JSON.stringify(t.entries)).not.toContain('hunter2');
  });

  it('keeps at most the limit, and says more were there', () => {
    const many = Array.from({ length: 5 }, (_, i) => node({ refId: `r${i}`, title: `B${i}` }));
    const t = elementsFromTree(tree(many), capture(), 3);
    expect(t.entries).toHaveLength(3);
    expect(t.truncated).toBe(true);
    expect(elementsFromTree(tree(many.slice(0, 1), true), capture()).truncated).toBe(true);
  });
});

function observerBridge(nodes: AccessibilityNode[]) {
  const reads: unknown[] = [];
  const bridge: Pick<DesktopControlBridge, 'observe' | 'accessibility'> = {
    async observe() {
      return capture();
    },
    async accessibility(_owner, req) {
      reads.push(req);
      return tree(nodes);
    },
  };
  return { bridge, reads };
}

describe('the observer and the element table', () => {
  it('reads the run\'s app\'s controls only where the run may already act', async () => {
    const allowed = observerBridge([node({ refId: 'r1', title: 'Send' })]);
    const look = await new DesktopObserver({ ...allowed, owner: 'p', screen: new PilotScreen(), target: { appName: 'Mail' }, access: { permits: async () => true } }).observe(signal);
    expect(look?.frame.elements?.get(1)).toMatchObject({ ref: 'r1' });
    expect(allowed.reads[0]).toMatchObject({ action: 'inspect_tree', appName: 'Mail' });
    expect(pilotFrameView(look!.frame)?.elements?.entries).toHaveLength(1);

    for (const [deps, why] of [
      [{ target: { appName: 'Mail' }, access: { permits: async () => false } }, 'not yet allowed'],
      [{ access: { permits: async () => true } }, 'no app: a whole-screen run'],
      [{ target: { appName: 'Mail' } }, 'no policy given'],
    ] as const) {
      const fake = observerBridge([node({ refId: 'r1' })]);
      const seen = await new DesktopObserver({ ...fake, owner: 'p', screen: new PilotScreen(), ...deps }).observe(signal);
      expect(seen?.frame.elements, why).toBeUndefined();
      expect(fake.reads, why).toEqual([]);
    }
  });

  it('still looks when the tree cannot be read', async () => {
    const bridge = { observe: async () => capture(), accessibility: async () => Promise.reject(new Error('AX off')) };
    const look = await new DesktopObserver({ bridge, owner: 'p', screen: new PilotScreen(), target: { appName: 'Mail' }, access: { permits: async () => true } }).observe(signal);
    expect(look?.frame.capture.screenshot_id).toBe('shot-1');
    expect(look?.frame.elements).toBeUndefined();
  });

  it('shows the planner the table and lets it press an element on that same look only', async () => {
    const elements = elementsFromTree(tree([node({ refId: 'r1', title: 'Send' })]), capture('shot-1'));
    const frame = { capture: capture('shot-1'), elements };
    let sent: PlannerModelRequest | null = null;
    const planner = new ModelPlanner({
      model: { name: 'openai:gpt-5', vision: true, stream: (req) => ((sent = req), (async function* () { yield 'press #1\n'; })()) },
      platform: 'darwin',
      view: pilotFrameView,
    });
    for await (const _ of planner.plan({ task: 'send it', mode: 'background', frame }, signal)) void _;
    expect(sent!.text).toContain('#1 button "Send" @ 100 50');
    const options = planner.parserOptions({ task: 'send it', mode: 'background', frame });
    const [cmd] = parseAll('press #1\n', options);
    expect(cmd).toMatchObject({ verb: 'el_press', args: { table: 'shot-1', element: { ref: 'r1' } } });

    const pressed: unknown[] = [];
    const screen = new PilotScreen();
    const exec = new DesktopExecutor({
      bridge: {
        act: async () => ({ kind: 'desktop_action_result', ok: true, appliedMode: 'background', message: 'ok' }),
        accessibility: async (_o, req) => (pressed.push(req.refId), { kind: 'desktop_action_result', ok: true, appliedMode: 'ax', message: 'ok' }),
      },
      owner: 'p',
      screen,
      focusMode: 'background',
    });
    screen.observed(capture('shot-1'));
    expect(await exec.execute(cmd as PilotCommand, signal)).toEqual({ ok: true });
    screen.observed(capture('shot-2'));
    expect(await exec.execute(cmd as PilotCommand, signal)).toEqual({ ok: false, error: 'that element table is out of date; look again' });
    expect(pressed).toEqual(['r1']);
  });
});
