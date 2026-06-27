import { randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs';
import path from 'node:path';
import { applyPatch, createTwoFilesPatch, parsePatch } from 'diff';
import type { Workspace } from '../../workspace/Workspace.js';

export const MAX_PATCH_LENGTH = 48_000;
const MAX_FILES = 20;
const MAX_FILE_BYTES = 512_000;

interface ProposedFile {
  path: string;
  before: string | null;
  after: string;
}

interface EditProposal {
  id: string;
  files: readonly ProposedFile[];
  diff: string;
}

function versionOf(stat: import('node:fs').BigIntStats): string {
  return [stat.dev, stat.ino, stat.mode, stat.nlink, stat.uid, stat.gid, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
}

export function readEditState(workspace: Workspace, filename: string) {
  if (/[\\:\u0000-\u001f\u007f]/.test(filename) || filename.startsWith('/') ||
      filename.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Expected a workspace-relative file path.');
  }

  const absolute = workspace.resolve(filename);
  if (workspace.isIgnored(absolute) ||
      workspace.canonicalPath(absolute) !== path.join(workspace.canonicalPath(workspace.root), filename)) {
    throw new Error(`Path is ignored or resolves outside its expected location: ${filename}`);
  }

  const initial = lstatSync(absolute, { bigint: true, throwIfNoEntry: false });
  if (!initial) return null;
  if (!initial.isFile() || initial.nlink !== 1n || initial.size > BigInt(MAX_FILE_BYTES)) {
    throw new Error(`Expected a regular text file with one link under ${MAX_FILE_BYTES} bytes: ${filename}`);
  }

  const fd = openSync(absolute, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const version = versionOf(initial);
    if (versionOf(fstatSync(fd, { bigint: true })) !== version) {
      throw new Error(`File changed while being opened: ${filename}`);
    }
    const buffer = Buffer.alloc(Number(initial.size) + 1);
    let length = 0;
    while (length < buffer.length) {
      const count = readSync(fd, buffer, length, buffer.length - length, null);
      if (!count) break;
      length += count;
    }
    const current = lstatSync(absolute, { bigint: true, throwIfNoEntry: false });
    if (!current || versionOf(current) !== version || length !== Number(initial.size)) {
      throw new Error(`File changed while being inspected: ${filename}`);
    }
    const bytes = buffer.subarray(0, length);
    const content = bytes.toString('utf8');
    if (content.includes('\0') || !Buffer.from(content).equals(bytes)) {
      throw new Error(`Expected UTF-8 text: ${filename}`);
    }
    return { content, version, mode: initial.mode, uid: initial.uid, gid: initial.gid };
  } finally {
    closeSync(fd);
  }
}

export function readEditTarget(workspace: Workspace, filename: string): string | null {
  return readEditState(workspace, filename)?.content ?? null;
}

export function buildProposal(files: ProposedFile[]): EditProposal {
  const edits = files.filter(({ before, after }) => before !== after);
  for (const { path: filename, after } of edits) {
    if (after.includes('\0') || Buffer.byteLength(after) > MAX_FILE_BYTES ||
        Buffer.from(after).toString('utf8') !== after) {
      throw new Error(`Replacement must be UTF-8 text under ${MAX_FILE_BYTES} bytes: ${filename}`);
    }
  }
  const diff = edits.map(({ path: filename, before, after }) =>
    createTwoFilesPatch(before === null ? '/dev/null' : `a/${filename}`,
      `b/${filename}`, before ?? '', after, '', '', { context: 3 }),
  ).join('');
  if (diff.length > MAX_PATCH_LENGTH) throw new Error('Review diff is too large. Split the edit into smaller proposals.');
  return { id: randomUUID(), files: edits, diff };
}

export function proposeReplacement(workspace: Workspace, filename: string, after: string): EditProposal {
  return buildProposal([{ path: filename, before: readEditTarget(workspace, filename), after }]);
}

/** Turn a script-generated diff into exact replacements against the current workspace. */
export function proposeUnifiedDiff(workspace: Workspace, diff: string): EditProposal {
  const patches = parsePatch(diff);
  if (!patches.length || patches.length > MAX_FILES) {
    throw new Error(`Expected changes to 1–${MAX_FILES} files.`);
  }

  const seen = new Set<string>();
  const files = patches.map((patch) => {
    const filename = patch.oldFileName?.startsWith('a/') ? patch.oldFileName.slice(2) : '';
    if (!filename || patch.newFileName !== `b/${filename}` || patch.isRename ||
        patch.isCopy || patch.isCreate || patch.isDelete || !patch.hunks.length || seen.has(filename)) {
      throw new Error('Expected one modification per existing file with matching a/ and b/ paths.');
    }
    if (patch.oldMode && patch.newMode && patch.oldMode !== patch.newMode) {
      throw new Error(`File mode changes are unsupported: ${filename}`);
    }
    seen.add(filename);
    const before = readEditTarget(workspace, filename);
    if (before === null) throw new Error(`File not found: ${filename}`);
    const after = applyPatch(before, patch, { fuzzFactor: 0, autoConvertLineEndings: true });
    if (after === false) throw new Error(`Patch does not match the current file: ${filename}`);
    return { path: filename, before, after };
  });
  return buildProposal(files);
}

export function checkEditProposal(workspace: Workspace, proposal: EditProposal): void {
  for (const file of proposal.files) {
    if (readEditTarget(workspace, file.path) !== file.before) {
      throw new Error(`Proposal is stale: ${file.path}. Generate a fresh preview.`);
    }
  }
}

/** Apply approved changes and report exactly which writes completed. */
export function applyEditProposal(
  workspace: Workspace,
  proposal: EditProposal,
  options: {
    action?: string;
    onValidated?: () => void;
    onWrite?: (filename: string, previousContent: string | null) => void;
  } = {},
): string {
  checkEditProposal(workspace, proposal);
  options.onValidated?.();
  const written: string[] = [];
  for (const file of proposal.files) {
    try {
      if (readEditTarget(workspace, file.path) !== file.before) {
        throw new Error('The file changed during apply.');
      }
      const result = workspace.writeFile(file.path, file.after, true, false);
      if (!result.startsWith('[OK]')) throw new Error(result);
      written.push(file.path);
      options.onWrite?.(file.path, file.before);
    } catch (error) {
      return `[ERROR] Apply stopped at ${file.path}: ${String(error)}. Completed writes: ${written.join(', ') || 'none'}. Inspect the failing file before retrying.`;
    }
  }
  return `[OK] ${options.action ?? 'Applied proposal'} ${proposal.id}: ${written.join(', ')}\n\n\`\`\`diff\n${proposal.diff}\`\`\``;
}

// Keep one pending proposal per agent so older previews cannot accumulate or be replayed.
const pending = new WeakMap<object, { workspace: Workspace; session: string | undefined; proposal: EditProposal }>();

export function rememberEditProposal(
  workspace: Workspace, owner: object, session: string | undefined, proposal: EditProposal,
): void {
  pending.set(owner, { workspace, session, proposal });
}

export function getEditProposal(
  workspace: Workspace, owner: object, session: string | undefined, id: string,
): EditProposal {
  const entry = pending.get(owner);
  if (!entry || entry.workspace !== workspace || entry.session !== session || entry.proposal.id !== id) {
    throw new Error('Proposal is unavailable. Generate a fresh preview.');
  }
  return entry.proposal;
}

export function consumeEditProposal(owner: object, proposal: EditProposal): void {
  if (pending.get(owner)?.proposal !== proposal) throw new Error('Proposal is no longer available.');
  pending.delete(owner);
}
