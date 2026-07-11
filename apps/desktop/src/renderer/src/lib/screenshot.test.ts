import { describe, expect, it } from 'vitest';
import type { CaptureSource } from '../../../shared/types/capture.js';
import { SCREENSHOT_CLOSED, groupCaptureSources, screenshotReducer, type ScreenshotEvent, type ScreenshotState } from './screenshot.js';

const source = (id: string, kind: 'screen' | 'window'): CaptureSource => ({ id, name: id, kind, thumbnailDataUrl: 'data:image/png;base64,AA==' });
const sources = [source('window:1:0', 'window'), source('screen:1:0', 'screen'), source('window:2:0', 'window')];
const run = (events: ScreenshotEvent[], start: ScreenshotState = SCREENSHOT_CLOSED) => events.reduce(screenshotReducer, start);
const choosing = () => run([{ type: 'open' }, { type: 'sources', list: { status: 'ok', sources } }]);

describe('screenshot picker', () => {
  it('loads the sources and offers them', () => {
    expect(run([{ type: 'open' }])).toEqual({ phase: 'loading' });
    expect(choosing()).toEqual({ phase: 'choosing', sources, busy: false });
  });

  it('explains the permission instead of listing nothing', () => {
    expect(run([{ type: 'open' }, { type: 'sources', list: { status: 'permission-needed' } }])).toEqual({ phase: 'permission' });
    expect(run([{ type: 'capture-started' }, { type: 'capture-finished', result: { status: 'permission-needed' } }], choosing())).toEqual({ phase: 'permission' });
  });

  it('closes after a capture and comes back after a cancelled area selection', () => {
    const busy = run([{ type: 'capture-started' }], choosing());
    expect(busy).toMatchObject({ busy: true });
    expect(run([{ type: 'capture-finished', result: { status: 'captured', attachments: [] } }], busy)).toBe(SCREENSHOT_CLOSED);
    expect(run([{ type: 'capture-finished', result: { status: 'cancelled' } }], busy)).toEqual({ phase: 'choosing', sources, busy: false, error: undefined });
  });

  it('shows why a capture failed and keeps the picker open', () => {
    const busy = run([{ type: 'capture-started' }], choosing());
    expect(run([{ type: 'capture-finished', result: { status: 'failed', message: 'That window is gone.' } }], busy)).toMatchObject({ phase: 'choosing', busy: false, error: 'That window is gone.' });
    expect(run([{ type: 'failed', message: 'boom' }], busy)).toMatchObject({ phase: 'choosing', busy: false, error: 'boom' });
    expect(run([{ type: 'open' }, { type: 'failed', message: 'boom' }])).toEqual({ phase: 'choosing', sources: [], busy: false, error: 'boom' });
  });

  it('ignores late results once closed', () => {
    expect(run([{ type: 'close' }, { type: 'sources', list: { status: 'ok', sources } }], choosing())).toBe(SCREENSHOT_CLOSED);
    expect(run([{ type: 'capture-started' }])).toBe(SCREENSHOT_CLOSED);
  });

  it('groups screens before windows', () => {
    const grouped = groupCaptureSources(sources);
    expect(grouped.screens.map(s => s.id)).toEqual(['screen:1:0']);
    expect(grouped.windows.map(s => s.id)).toEqual(['window:1:0', 'window:2:0']);
  });
});
