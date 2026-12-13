import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DesktopCaptureResult, DesktopControlBridge } from '../../../src/types/desktopControl.js';
import { RunRecorder, type PlannerModel, type TaskResult } from '../../../src/services/flexPilot/index.js';
import { PilotController, PilotNotesFile, RunHistoryFile, type PilotHostEvent } from '../../../src/services/flexPilot/desktop/index.js';

/** A screenshot whose pixels are a marker that must never leave memory. */
const PIXELS = 'iVBORw0KGgoSCREENPIXELSMARKER';

function capture(n: number): DesktopCaptureResult {
  return {
    kind: 'desktop_screenshot', screenshot_id: `shot-${n}`, mimeType: 'image/png', dataUrl: `data:image/png;base64,${PIXELS}${n}`,
    imageWidth: 800, imageHeight: 600, logicalBounds: { x: 0, y: 0, width: 800, height: 600 }, scaleFactor: 1, targetType: 'display', capturedAt: 0,
  };
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

describe('what Flex Pilot keeps', () => {
  it('writes the run record and notes as text only: no screenshot or typed text ever reaches a file', async () => {
    const home = mkdtempSync(path.join(tmpdir(), 'pilot-home-'));
    const history = new RunHistoryFile(home);
    const notes = new PilotNotesFile(home);
    notes.write({ instructions: 'be brief', apps: [] });
    const recorder = new RunRecorder();
    const events: PilotHostEvent[] = [];
    let shot = 0;
    const bridge: Pick<DesktopControlBridge, 'act' | 'accessibility' | 'observe' | 'stop' | 'resolveTargetApp'> = {
      resolveTargetApp: async () => ({ pid: 1, appName: 'Notes', appId: 'app.notes' }),
      act: async () => ({ kind: 'desktop_action_result', ok: true, appliedMode: 'background', message: 'ok' }),
      accessibility: async () => ({ kind: 'desktop_action_result', ok: true, appliedMode: 'ax', message: 'ok' }),
      observe: async () => capture(++shot),
      stop: async () => undefined,
    };
    let turn = 0;
    const replies = ['click 10 10\ntype "zebra42"\n', 'done "typed it"\n'];
    const sentImages: string[] = [];
    const planner: PlannerModel = {
      name: 'openai:gpt-5',
      vision: true,
      stream: (request) =>
        (async function* () {
          sentImages.push(...request.images.map((i) => i.dataUrl));
          yield replies[turn++] ?? 'done "x"\n';
        })(),
    };
    const done = new Promise<TaskResult>((resolve) => {
      const controller = new PilotController({
        bridge,
        platform: 'darwin',
        planner: () => planner,
        evaluateApp: () => ({ status: 'allowed', reason: 'ok' }) as never,
        textRules: () => null,
        guidance: () => ({ instructions: notes.read().instructions ? [notes.read().instructions] : [] }),
        emit: (event) => {
          events.push(event);
          const record = recorder.feed(event);
          if (record) history.add(record);
          if (event.type === 'finished') resolve(event.result);
        },
        newId: () => 'run-1',
      });
      controller.start({ task: 'type hello in Notes', mode: 'background', app: 'Notes' });
    });
    expect(await done).toMatchObject({ status: 'done' });

    // The model did see the screen: the pictures exist in memory for that, and only there.
    expect(sentImages.some((url) => url.includes(PIXELS))).toBe(true);
    expect(JSON.stringify(events)).not.toContain(PIXELS);
    const files = filesUnder(home);
    expect(files.map((f) => path.basename(f)).sort()).toEqual(['flex-pilot-history.json', 'flex-pilot-notes.json']);
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(text).not.toContain(PIXELS);
      expect(text).not.toContain('data:image');
      expect(text).not.toContain('data:audio');
      expect(text).not.toContain('zebra42');
    }
    expect(history.list()[0]).toMatchObject({ task: 'type hello in Notes', status: 'done', lines: [{ line: 'click 10 10' }, { line: 'type "…"' }] });
  });
});
