import { describe, expect, it } from 'vitest';
import { classifyOpenTarget, copyCapture, copyRegion, openTarget, type OpenHost } from '../../../src/services/flexPilot/desktop/openTargets.js';

const signal = new AbortController().signal;

function fakeHost(fail?: string) {
  const calls: unknown[][] = [];
  const host: OpenHost = {
    openLink: async (url) => void calls.push(['link', url]),
    openFolder: async (folder) => void calls.push(['folder', folder]),
    openApp: async (name, options) => {
      if (fail) throw new Error(fail);
      calls.push(['app', name, options]);
    },
  };
  return { host, calls };
}

describe('open targets', () => {
  it('reads web and mail links, known folders and app names', () => {
    expect(classifyOpenTarget('https://example.com/a?b=1')).toEqual({ kind: 'link', url: 'https://example.com/a?b=1' });
    expect(classifyOpenTarget('example.com')).toEqual({ kind: 'link', url: 'https://example.com' });
    expect(classifyOpenTarget('mailto:sam@example.com?subject=Hi')).toEqual({ kind: 'link', url: 'mailto:sam@example.com?subject=Hi' });
    expect(classifyOpenTarget(' Downloads ')).toEqual({ kind: 'folder', folder: 'downloads' });
    expect(classifyOpenTarget('Movies')).toEqual({ kind: 'folder', folder: 'videos' });
    expect(classifyOpenTarget('Visual Studio Code')).toEqual({ kind: 'app', name: 'Visual Studio Code' });
    expect(classifyOpenTarget('Système')).toEqual({ kind: 'app', name: 'Système' });
    // Not hosts: a file name and a bundle id stay names.
    expect(classifyOpenTarget('README.md')).toEqual({ kind: 'app', name: 'README.md' });
  });

  it('refuses other schemes, paths, options and odd names', () => {
    expect(classifyOpenTarget('file:///etc/passwd').kind).toBe('invalid');
    expect(classifyOpenTarget('javascript:alert(1)').kind).toBe('invalid');
    expect(classifyOpenTarget('mailto:a@example.com?bcc=x@example.com').kind).toBe('invalid');
    expect(classifyOpenTarget('https://user:pw@example.com').kind).toBe('invalid');
    expect(classifyOpenTarget('/Applications/Calculator.app')).toMatchObject({ kind: 'invalid', error: expect.stringContaining('never a path') });
    expect(classifyOpenTarget('..\\Windows').kind).toBe('invalid');
    expect(classifyOpenTarget('-a Terminal').kind).toBe('invalid');
    expect(classifyOpenTarget('Notes; rm -rf ~').kind).toBe('invalid');
    expect(classifyOpenTarget('x'.repeat(101)).kind).toBe('invalid');
    expect(classifyOpenTarget('   ').kind).toBe('invalid');
  });

  it('opens links and folders, and an app after the app policy, in the background when asked', async () => {
    const { host, calls } = fakeHost();
    expect(await openTarget(host, 'https://example.com', { background: true }, signal)).toEqual({ ok: true });
    expect(await openTarget(host, 'Documents', { background: true }, signal)).toEqual({ ok: true });
    const checked: unknown[] = [];
    const access = { refusal: async (where: unknown) => (checked.push(where), null) };
    expect(await openTarget(host, 'Notes', { access, background: true }, signal)).toEqual({ ok: true });
    expect(checked).toEqual([{ target: { appName: 'Notes' } }]);
    expect(calls).toEqual([['link', 'https://example.com'], ['folder', 'documents'], ['app', 'Notes', { background: true }]]);
  });

  it('ends the task when the app policy refuses, and reports a failed launch', async () => {
    const { host, calls } = fakeHost();
    const access = { refusal: async () => '1Password is protected' };
    expect(await openTarget(host, '1Password', { access, background: false }, signal)).toEqual({ ok: false, error: '1Password is protected', denied: true });
    expect(await openTarget(host, '/bin/sh', { access, background: false }, signal)).toMatchObject({ ok: false });
    expect(calls).toEqual([]);
    expect(await openTarget(fakeHost('no such app').host, 'Nopeapp', { background: false }, signal)).toEqual({ ok: false, error: 'could not open Nopeapp: no such app' });
  });

  it('copies only the part of the screenshot the region covers', async () => {
    const shot = { imageWidth: 200, imageHeight: 100 };
    expect(copyRegion({ x: -10, y: 50.4, w: 300, h: 80 }, shot)).toEqual({ x: 0, y: 50, w: 200, h: 50 });
    expect(copyRegion({ x: 250, y: 10, w: 10, h: 10 }, shot)).toBeNull();
    const copied: unknown[] = [];
    const host = { copyImage: async (dataUrl: string, region: unknown) => void copied.push([dataUrl, region]) };
    const capture = { ...shot, dataUrl: 'data:image/png;base64,AA' } as never;
    expect(await copyCapture(host, capture, { x: 10, y: 10, w: 20, h: 20 }, signal)).toEqual({ ok: true });
    expect(await copyCapture(host, capture, { x: 500, y: 10, w: 20, h: 20 }, signal)).toEqual({ ok: false, error: 'that region is outside the screenshot' });
    expect(copied).toEqual([['data:image/png;base64,AA', { x: 10, y: 10, w: 20, h: 20 }]]);
  });
});
