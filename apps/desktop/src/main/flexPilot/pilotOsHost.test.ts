import { describe, expect, it } from 'vitest';
import { createPilotClipboard, createPilotOpener, type PilotOsDeps } from './pilotOsHost.js';

function fakeDeps(over: Partial<PilotOsDeps> = {}) {
  const calls: unknown[][] = [];
  const deps: PilotOsDeps = {
    platform: 'darwin',
    openExternal: async (url) => void calls.push(['external', url]),
    openPath: async (path) => (calls.push(['path', path]), ''),
    folderPath: (folder) => `/Users/me/${folder}`,
    run: async (file, args) => void calls.push(['run', file, args]),
    writeImage: (dataUrl, region) => void calls.push(['image', dataUrl, region]),
    ...over,
  };
  return { deps, calls };
}

describe('the Flex Pilot OS host', () => {
  it('opens links, known folders and apps by name, in the background when asked', async () => {
    const { deps, calls } = fakeDeps();
    const opener = createPilotOpener(deps);
    await opener.openLink('https://example.com');
    await opener.openFolder('downloads');
    await opener.openApp('Notes', { background: true });
    await opener.openApp('Notes', { background: false });
    expect(calls).toEqual([
      ['external', 'https://example.com'],
      ['path', '/Users/me/downloads'],
      ['run', '/usr/bin/open', ['-g', '-a', 'Notes']],
      ['run', '/usr/bin/open', ['-a', 'Notes']],
    ]);
  });

  it('reports a folder that will not open, and apps by name off macOS', async () => {
    await expect(createPilotOpener(fakeDeps({ openPath: async () => 'Failed to open path' }).deps).openFolder('desktop')).rejects.toThrow('Failed to open path');
    const { deps, calls } = fakeDeps({ platform: 'linux' });
    await expect(createPilotOpener(deps).openApp('Notes', { background: true })).rejects.toThrow('only available on macOS');
    expect(calls).toEqual([]);
  });

  it('puts the region on the clipboard', async () => {
    const { deps, calls } = fakeDeps();
    await createPilotClipboard(deps).copyImage('data:image/png;base64,AA', { x: 1, y: 2, w: 3, h: 4 });
    expect(calls).toEqual([['image', 'data:image/png;base64,AA', { x: 1, y: 2, w: 3, h: 4 }]]);
  });
});
