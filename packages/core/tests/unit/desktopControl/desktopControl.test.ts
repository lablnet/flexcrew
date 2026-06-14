import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import {
  denormalizeGeminiCoordinate,
  imagePixelToLogicalPoint,
} from '../../../src/services/desktopControl/coordinates.js';
import { executeNativeComputerAction } from '../../../src/services/desktopControl/nativeActionTranslator.js';
import {
  detectNativeComputerUseProvider,
  createScopedNativeComputerUseTool,
} from '../../../src/llm/computerUseAdapter.js';
import { prepareModelHistory } from '../../../src/llm/modelHistory.js';
import { ContextManager } from '../../../src/context/manager.js';
import { serializeMessages } from '../../../src/services/session/messageSerializer.js';
import {
  allowDesktopAppAlways,
  blockDesktopApp,
  loadDesktopControlPermissions,
} from '../../../src/services/desktopControl/appPermissionsStore.js';
import { evaluateDesktopAppAccess } from '../../../src/services/desktopControl/appPolicy.js';
import {
  applyApprovalChoice,
  createApprovalSessionState,
  shouldAutoApprove,
} from '../../../src/services/agent/approvalChoice.js';
import {
  setDesktopControlBridge,
  withDesktopControlContext,
} from '../../../src/services/bridge/desktopControlBridge.js';
import { desktopObserveTool, desktopActTool } from '../../../src/tools/desktopControl/index.js';
import type { AgentConfig } from '../../../src/types/core.js';
import type { DesktopControlBridge } from '../../../src/types/desktopControl.js';

describe('Desktop Computer Use', () => {
  let tempHome: string;
  const origHome = process.env.FLEXCREW_HOME;

  beforeEach(() => {
    tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-dc-test-'));
    process.env.FLEXCREW_HOME = tempHome;
  });

  afterEach(() => {
    setDesktopControlBridge(null);
    if (origHome === undefined) delete process.env.FLEXCREW_HOME;
    else process.env.FLEXCREW_HOME = origHome;
    fs.rmSync(tempHome, { recursive: true, force: true });
  });

  it('denormalizes Gemini 0-999 coordinates and maps image pixels to multi-monitor logical points', () => {
    expect(denormalizeGeminiCoordinate(500, 1440)).toBe(720);
    expect(denormalizeGeminiCoordinate(999, 1000)).toBe(999);
    expect(denormalizeGeminiCoordinate(-10, 1000)).toBe(0);

    // Secondary monitor at x=-1920, y=0, 1920x1080 logical, captured at 1600x900
    const pt = imagePixelToLogicalPoint(800, 450, 1600, 900, {
      x: -1920,
      y: 0,
      width: 1920,
      height: 1080,
    });
    expect(pt).toEqual({ x: -960, y: 540 });
  });

  it('detects native computer use providers and falls back to unified', () => {
    expect(detectNativeComputerUseProvider('anthropic:claude-opus-4-5')).toBe('anthropic');
    expect(detectNativeComputerUseProvider('openai:computer-use-preview')).toBe('openai');
    expect(detectNativeComputerUseProvider('ollama:qwen2.5vl')).toBe('unified');
    expect(detectNativeComputerUseProvider('anthropic:claude-opus-4-5', 'unified')).toBe('unified');
  });

  it('enforces per-app allowlists, protected app blocklist, and never bypasses via autoApproveEdits', () => {
    expect(evaluateDesktopAppAccess({ appName: '1Password', appId: 'com.1password.1password' }, { allowAnyApp: true }).status).toBe('blocked');
    expect(evaluateDesktopAppAccess({ appName: 'FlexCrew', appId: 'com.flexcrew.desktop' }, { allowAnyApp: true }).status).toBe('blocked');
    expect(evaluateDesktopAppAccess({ appName: 'Unity', appId: 'com.unity3d.UnityEditor5.x' }).status).toBe('ask');

    allowDesktopAppAlways('com.unity3d.UnityEditor5.x');
    expect(evaluateDesktopAppAccess({ appName: 'Unity', appId: 'com.unity3d.UnityEditor5.x' }).status).toBe('allowed');

    blockDesktopApp('com.unity3d.UnityEditor5.x');
    expect(evaluateDesktopAppAccess({ appName: 'Unity', appId: 'com.unity3d.UnityEditor5.x' }, { allowAnyApp: true }).status).toBe('blocked');

    const baseConfig = {
      autoApproveEdits: true,
      autoApproveShell: true,
      isSubagent: true,
      projectRoot: tempHome,
    } as AgentConfig;
    const sessionState = createApprovalSessionState();
    sessionState.autoApproveEdits = true;
    expect(shouldAutoApprove('desktop_control', baseConfig, sessionState)).toBe(false);

    const [approved, , always] = applyApprovalChoice(
      'always',
      'desktop_control',
      'App: Calculator\nApp ID: com.apple.calculator\nAction: click',
      baseConfig,
      sessionState,
      tempHome
    );
    expect(approved).toBe(true);
    expect(always).toBe(true);
    expect(loadDesktopControlPermissions().alwaysAllowedApps).toContain('com.apple.calculator');
  });

  it('estimates vision tokens cleanly, prunes older screenshots, and adapts ToolMessages for Ollama', () => {
    const bigBase64 = 'A'.repeat(200_000);
    const dataUrl = `data:image/png;base64,${bigBase64}`;
    const ctx = new ContextManager(128_000);
    ctx.addMessage(
      new ToolMessage({
        tool_call_id: 'tc-1',
        content: [
          { type: 'text', text: 'Screenshot 1' },
          { type: 'image_url', image_url: { url: dataUrl } },
        ] as any,
      })
    );
    const usage = ctx.getContextUsage();
    expect(usage.used).toBeLessThan(2000);

    const msgs = [1, 2, 3, 4].flatMap((n) => [
      new AIMessage({ content: '', tool_calls: [{ id: `tc-${n}`, name: 'desktop_observe', args: {} }] }),
      new ToolMessage({
        tool_call_id: `tc-${n}`,
        content: [
          { type: 'text', text: `Shot ${n}` },
          { type: 'image_url', image_url: { url: dataUrl } },
        ] as any,
      }),
    ]);

    const anthropicHist = prepareModelHistory(msgs, 'anthropic:claude-sonnet-4-5');
    const keptAnthropicImages = anthropicHist.filter(
      (m) => m.getType() === 'tool' && Array.isArray(m.content) && m.content.some((b: any) => b.type === 'image_url')
    );
    expect(keptAnthropicImages).toHaveLength(3);

    const ollamaHist = prepareModelHistory(msgs, 'ollama:qwen2.5vl');
    const ollamaTools = ollamaHist.filter((m) => m.getType() === 'tool');
    expect(ollamaTools.every((t) => typeof t.content === 'string')).toBe(true);
    expect(ollamaHist.some((m) => m instanceof HumanMessage && Array.isArray(m.content))).toBe(true);

    const serialized = serializeMessages(msgs);
    expect(JSON.stringify(serialized)).not.toContain(bigBase64);
  });

  it('invokes desktop_observe and desktop_act through scoped bridge with app allowlist', async () => {
    allowDesktopAppAlways('com.unity3d.unityeditor5.x');
    const mockBridge: DesktopControlBridge = {
      isAvailable: async () => true,
      getPermissions: async () => ({ platform: 'darwin', screenRecording: 'granted', accessibility: 'granted' }),
      requestPermissions: async () => ({ platform: 'darwin', screenRecording: 'granted', accessibility: 'granted' }),
      observe: async () => ({
        kind: 'desktop_screenshot',
        screenshot_id: 'shot-123',
        mimeType: 'image/png',
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        imageWidth: 1280,
        imageHeight: 720,
        logicalBounds: { x: 0, y: 0, width: 1280, height: 720 },
        scaleFactor: 2,
        targetType: 'window',
        window: {
          windowId: '99',
          pid: 4242,
          appName: 'Unity',
          appId: 'com.unity3d.UnityEditor5.x',
          title: 'MyGame - Unity',
          bounds: { x: 0, y: 0, width: 1280, height: 720 },
          displayId: '1',
          isFocused: true,
          isMinimized: false,
        },
        capturedAt: Date.now(),
      }),
      accessibility: async () => ({
        pid: 4242,
        appName: 'Unity',
        appId: 'com.unity3d.UnityEditor5.x',
        truncated: false,
        nodes: [],
      }),
      resolveTargetApp: async () => ({
        pid: 4242,
        appName: 'Unity',
        appId: 'com.unity3d.UnityEditor5.x',
        title: 'MyGame - Unity',
      }),
      act: async (_session, req) => ({
        kind: 'desktop_action_result',
        ok: true,
        appliedMode: 'foreground',
        message: `Clicked at ${req.x},${req.y}`,
        screenshot: {
          kind: 'desktop_screenshot',
          screenshot_id: 'shot-124',
          mimeType: 'image/png',
          dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
          imageWidth: 1280,
          imageHeight: 720,
          logicalBounds: { x: 0, y: 0, width: 1280, height: 720 },
          scaleFactor: 2,
          targetType: 'window',
          capturedAt: Date.now(),
        },
      }),
      pause: async () => {},
      resume: async () => {},
      stop: async () => {},
      getState: () => ({ active: false, paused: false }),
    };

    setDesktopControlBridge(mockBridge);
    const observe = desktopObserveTool;
    const act = desktopActTool;

    const obsOut = await withDesktopControlContext('test-session', undefined, () =>
      observe._call({ action: 'capture', appName: 'Unity' })
    );
    expect(Array.isArray(obsOut)).toBe(true);

    const actOut = await withDesktopControlContext('test-session', undefined, () =>
      act._call({ action: 'click', screenshot_id: 'shot-123', x: 640, y: 40 })
    );
    expect(Array.isArray(actOut)).toBe(true);
    expect((actOut as Array<{ text?: string }>)[0]?.text).toContain('screenshot_id=shot-124');

    const ref: { current?: string } = {};
    const nativeCap = await executeNativeComputerAction(
      mockBridge,
      'test-session',
      { action: 'left_click', coordinate: [300, 200] },
      ref
    );
    expect(nativeCap.screenshot_id).toBe('shot-124');
    expect(ref.current).toBe('shot-124');

    const scopedTool = createScopedNativeComputerUseTool('anthropic:claude-opus-4-5', 'native', 'test-session');
    expect(scopedTool).not.toBeNull();
  });
});
