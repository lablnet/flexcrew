import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { DesignCanvasStore } from '../../../src/services/design/designCanvasStore.js';

describe('DesignCanvasStore', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'design-store-'));
    // sessionStoreRoot — same role as desktop getDesktopAppRoot(), not a user workspace folder
    DesignCanvasStore.setContext(tmpDir, 'design-test-1');
  });

  afterEach(() => {
    DesignCanvasStore.clearContext();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('creates and loads empty document', () => {
    const doc = DesignCanvasStore.load();
    expect(doc.version).toBe(1);
    expect(doc.artboards).toHaveLength(1);
    expect(doc.artboards[0].elements).toHaveLength(0);
  });

  it('persists element updates', () => {
    let doc = DesignCanvasStore.load();
    doc = DesignCanvasStore.upsertElements(doc, doc.artboards[0].id, [
      {
        id: 'btn-1',
        type: 'button',
        x: 100,
        y: 200,
        width: 120,
        height: 40,
        text: 'Get started',
        fill: '#6366f1',
      },
    ], []);
    DesignCanvasStore.save(doc);

    DesignCanvasStore.setContext(tmpDir, 'design-test-1');
    const reloaded = DesignCanvasStore.load();
    expect(reloaded.artboards[0].elements).toHaveLength(1);
    expect(reloaded.artboards[0].elements[0].text).toBe('Get started');
  });
});