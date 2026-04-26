import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDesktopFolderStore } from '../../../src/services/workspace/desktopFolderStore.js';

describe('createDesktopFolderStore', () => {
  let tmpHome: string;
  let prevHome: string | undefined;

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-test-'));
    prevHome = process.env.AGENTBUILD_HOME;
    process.env.AGENTBUILD_HOME = tmpHome;
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.AGENTBUILD_HOME;
    else process.env.AGENTBUILD_HOME = prevHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  });

  it('persists and clears a workspace folder', () => {
    const store = createDesktopFolderStore('test_workspace.json');
    expect(store.getFolder()).toBeNull();

    const folder = path.join(tmpHome, 'my-project');
    fs.mkdirSync(folder, { recursive: true });
    store.setFolder(folder);
    expect(store.getFolder()).toBe(folder);

    store.clear();
    expect(store.getFolder()).toBeNull();
  });

  it('isolates stores by filename', () => {
    const code = createDesktopFolderStore('code_workspace.json');
    const design = createDesktopFolderStore('design_workspace.json');

    const codeDir = path.join(tmpHome, 'code');
    const designDir = path.join(tmpHome, 'design');
    fs.mkdirSync(codeDir, { recursive: true });
    fs.mkdirSync(designDir, { recursive: true });

    code.setFolder(codeDir);
    design.setFolder(designDir);

    expect(code.getFolder()).toBe(codeDir);
    expect(design.getFolder()).toBe(designDir);
  });
});