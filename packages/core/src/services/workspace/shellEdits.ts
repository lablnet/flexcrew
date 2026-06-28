import type { Workspace } from '../../workspace/Workspace.js';
import { buildProposal, readEditState } from './editProposals.js';

type FileState = NonNullable<ReturnType<typeof readEditState>>;

interface ShellEdit {
  path: string;
  before: FileState;
  after: FileState;
}

interface ShellUndo {
  workspace: Workspace;
  session: string;
  proposal: ReturnType<typeof buildProposal>;
  edits: ShellEdit[];
}

const pending = new WeakMap<object, ShellUndo>();
const activeRuns = new Set<string>();

/** Serialize tracked commands that share the same physical workspace. */
export function beginShellTracking(workspace: Workspace): () => void {
  const root = workspace.canonicalPath(workspace.root);
  if (activeRuns.has(root)) throw new Error('A tracked shell command is already running in this workspace.');
  activeRuns.add(root);
  return () => { activeRuns.delete(root); };
}

/** Snapshot only the files declared for this command. */
export function captureShellTargets(workspace: Workspace, targets: readonly string[]) {
  return new Map([...new Set(targets)].map((filename) => [filename, readEditState(workspace, filename)]));
}

/** Report changes observed during execution and retain reversible text edits. */
export function recordShellEdits(
  workspace: Workspace,
  owner: object,
  session: string,
  before: ReturnType<typeof captureShellTargets>,
  onWrite?: (filename: string, previousContent: string | null) => void,
): string {
  const edits: ShellEdit[] = [];
  const report: string[] = [];
  for (const [filename, original] of before) {
    try {
      const current = readEditState(workspace, filename);
      if (!original && !current) continue;
      if (!original || !current) {
        onWrite?.(filename, original?.content ?? null);
        report.push(`- ${filename}: ${current ? 'created' : 'deleted'} (content undo unavailable)`);
      } else if (original.mode !== current.mode || original.uid !== current.uid || original.gid !== current.gid) {
        if (original.content !== current.content) onWrite?.(filename, original.content);
        report.push(`- ${filename}: mode or ownership changed (content undo unavailable)`);
      } else if (original.content !== current.content) {
        onWrite?.(filename, original.content);
        edits.push({ path: filename, before: original, after: current });
        report.push(`- ${filename}: text changed`);
      }
    } catch {
      report.push(`- ${filename}: resulting state could not be verified`);
    }
  }
  if (!report.length) return 'No changes observed in declared files.';

  // A new change invalidates the prior undo slot, even when it cannot be recorded.
  pending.delete(owner);
  if (edits.length) {
    try {
      const proposal = buildProposal(edits.map(({ path, before, after }) => ({
        path, before: after.content, after: before.content,
      })));
      pending.set(owner, { workspace, session, proposal, edits });
      report.push(`Undo ID for text edits: ${proposal.id}. Use undo_shell_edit only at the user's request.`);
    } catch (error) {
      report.push(`Undo unavailable: ${String(error)}`);
    }
  }
  return ['Observed changes in declared files:', ...report].join('\n');
}

export function getShellUndo(workspace: Workspace, owner: object, session: string, id: string): ShellUndo {
  const undo = pending.get(owner);
  if (!undo || undo.workspace !== workspace || undo.session !== session || undo.proposal.id !== id) {
    throw new Error('Shell edit undo is unavailable in this session.');
  }
  return undo;
}

/** Check all versions again after approval, including edits that restored the same bytes. */
export function checkShellUndo(workspace: Workspace, owner: object, undo: ShellUndo): void {
  if (activeRuns.has(workspace.canonicalPath(workspace.root))) {
    throw new Error('Wait for the tracked shell command to finish before undoing edits.');
  }
  if (pending.get(owner) !== undo) throw new Error('Shell edit undo is no longer available.');
  for (const edit of undo.edits) {
    const current = readEditState(workspace, edit.path);
    if (current?.version !== edit.after.version || current.content !== edit.after.content) {
      throw new Error(`Undo would overwrite a later change to ${edit.path}.`);
    }
  }
}

export function consumeShellUndo(owner: object, undo: ShellUndo): void {
  if (pending.get(owner) !== undo) throw new Error('Shell edit undo is no longer available.');
  pending.delete(owner);
}
