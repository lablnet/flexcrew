import { useCallback, useState } from 'react';
import { CheckSquare, FileCode, FilePlus, GitCompare, Plus, RefreshCw, Save, Terminal as TerminalIcon, Trash2, X } from 'lucide-react';
import { DiffBlock, EmptyState, InlineError, SegmentedControl, Skeleton } from '@flexcrew/ui';
import { useApi } from '../../hooks/useApi.js';
import { errorMessage } from '../../hooks/useAsync.js';
import { useNewFileForm } from '../../hooks/useNewFileForm.js';
import { useWorkspaceFiles } from '../../hooks/useWorkspaceFiles.js';
import type { AgentTodo } from '../../lib/agentTodos.js';
import { FileTree } from '../workspaces/FileTree.js';
import { Terminal } from '../workspaces/Terminal.js';

type DockTab = 'files' | 'changes' | 'tasks' | 'terminal';

const TABS: ReadonlyArray<readonly [DockTab, string]> = [
  ['files', 'Files'],
  ['changes', 'Changes'],
  ['tasks', 'Tasks'],
  ['terminal', 'Terminal'],
];

interface TaskItem { id: string; text: string; done: boolean }

/** Desktop-parity Code Workspace Dock: multi-tab Files + inline editor, Git Changes/Diff, Tasks, and Sandbox Terminal. */
export function CodeWorkspaceDock({ workspaceId, onClose, agentTodos = [] }: { workspaceId: string; onClose: () => void; /** The agent's latest task list (from its `update_todos` calls). */ agentTodos?: readonly AgentTodo[] }) {
  const api = useApi();
  const [tab, setTab] = useState<DockTab>('files');
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [diffText, setDiffText] = useState<string>('');
  const [statusText, setStatusText] = useState<string>('');
  const [gitBusy, setGitBusy] = useState(false);
  const [gitError, setGitError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [taskDraft, setTaskDraft] = useState('');

  const files = useWorkspaceFiles(workspaceId);
  const newFile = useNewFileForm(files.create);

  const openFileTab = useCallback(async (path: string) => {
    setOpenTabs((prev) => prev.includes(path) ? prev : [...prev, path]);
    await files.select(path);
  }, [files]);

  const closeFileTab = (path: string) => {
    setOpenTabs((prev) => prev.filter((p) => p !== path));
  };

  const refreshGit = useCallback(async () => {
    setGitBusy(true);
    setGitError(null);
    try {
      const [statusRes, diffRes] = await Promise.all([
        api.exec(workspaceId, 'git status --short'),
        api.exec(workspaceId, 'git diff'),
      ]);
      setStatusText(statusRes.stdout.trim() || 'Clean working tree (or not a git repo).');
      setDiffText(diffRes.stdout.trim());
    } catch (e) {
      setGitError(errorMessage(e));
    } finally {
      setGitBusy(false);
    }
  }, [api, workspaceId]);

  const handleTabChange = (next: DockTab) => {
    setTab(next);
    if (next === 'changes' && !statusText && !gitBusy) void refreshGit();
  };

  return (
    <aside aria-label="Workspace dock" className="hidden h-full w-[440px] shrink-0 flex-col border-l border-white/[0.06] bg-surface-sidebar lg:flex xl:w-[540px]">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2">
        <div className="flex items-center gap-2">
          {tab === 'files' && <FileCode className="h-4 w-4 text-brand-lighter" />}
          {tab === 'changes' && <GitCompare className="h-4 w-4 text-brand-lighter" />}
          {tab === 'tasks' && <CheckSquare className="h-4 w-4 text-brand-lighter" />}
          {tab === 'terminal' && <TerminalIcon className="h-4 w-4 text-brand-lighter" />}
          <SegmentedControl label="Dock tab" value={tab} options={TABS} onChange={handleTabChange} />
        </div>
        <button type="button" onClick={onClose} aria-label="Close workspace dock"
          className="cursor-pointer rounded-md border-0 bg-transparent p-1 text-subtle hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      {files.error && <div className="px-3 pt-2"><InlineError message={files.error} /></div>}

      {tab === 'files' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-48 shrink-0 flex-col border-b border-white/[0.06]">
            <form onSubmit={newFile.submit} className="flex items-center gap-1 p-2">
              <input aria-label="New file path" value={newFile.path} onChange={(e) => newFile.setPath(e.target.value)} placeholder="new/file.ts"
                className="min-w-0 flex-1 rounded-md border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand" />
              <button type="submit" aria-label="Create file" disabled={!newFile.canCreate}
                className="cursor-pointer rounded-md border-0 bg-transparent p-1.5 text-subtle hover:text-white disabled:opacity-40">
                <FilePlus className="h-4 w-4" />
              </button>
            </form>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {files.loading && !files.listing ? <Skeleton /> : (
                <FileTree nodes={files.tree} selected={files.selected} onSelect={(path) => void openFileTab(path)} onDelete={(path) => void files.remove(path)} />
              )}
            </div>
          </div>

          {openTabs.length > 0 && (
            <div className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.06] bg-surface-sidebar px-2 py-1">
              {openTabs.map((path) => (
                <div key={path} className={`flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-2xs ${files.selected === path ? 'bg-brand/20 text-white' : 'text-subtle hover:bg-white/5 hover:text-white'}`}>
                  <button type="button" onClick={() => void files.select(path)} className="cursor-pointer border-0 bg-transparent p-0 font-mono text-inherit">
                    {path.split('/').pop()}
                  </button>
                  <button type="button" aria-label={`Close ${path}`} onClick={() => closeFileTab(path)} className="cursor-pointer border-0 bg-transparent p-0 text-subtle hover:text-white">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex min-h-0 flex-1 flex-col bg-surface-canvas">
            {files.selected === null ? (
              <div className="flex min-h-0 flex-1 items-center justify-center p-4">
                <EmptyState compact title="Select a file" hint="Click any file above to inspect or edit it." />
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-1.5">
                  <span className="min-w-0 truncate font-mono text-xs text-subtle-light" title={files.selected}>
                    {files.selected}{files.dirty ? ' •' : ''}
                  </span>
                  <button type="button" onClick={() => void files.save()} disabled={!files.dirty || files.saving}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border-0 bg-brand px-2.5 py-1 text-xs font-medium text-brand-on disabled:opacity-40">
                    <Save className="h-3.5 w-3.5" /> {files.saving ? 'Saving…' : 'Save'}
                  </button>
                </div>
                <textarea aria-label="File contents" spellCheck={false} value={files.content} onChange={(e) => files.edit(e.target.value)}
                  className="min-h-0 flex-1 resize-none border-0 bg-transparent p-3 font-mono text-xs leading-relaxed text-white outline-none" />
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'changes' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">Git Status & Diff</span>
            <button type="button" disabled={gitBusy} onClick={() => void refreshGit()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-2xs text-white hover:bg-white/10 disabled:opacity-40">
              <RefreshCw className={`h-3 w-3 ${gitBusy ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
          {gitError && <InlineError message={gitError} />}
          <pre className="m-0 whitespace-pre-wrap rounded-xl border border-white/10 bg-surface-code p-3 font-mono text-xs text-subtle-light">{statusText || 'Click Refresh to inspect git status in the sandbox.'}</pre>
          {diffText && <DiffBlock filePath="Workspace diff" action="Edit" diffBody={diffText} />}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="flex min-h-0 flex-1 flex-col p-3 space-y-3">
          {agentTodos.length > 0 && (
            <div className="space-y-1 rounded-xl border border-brand/30 bg-brand/[0.06] p-2.5" aria-label="Agent plan">
              <div className="text-2xs font-semibold uppercase tracking-wide text-brand-lighter">Agent plan</div>
              {agentTodos.map((t, i) => (
                <div key={`${i}:${t.text}`} className="flex items-start gap-2 text-xs">
                  <span aria-hidden className="mt-0.5 w-4 shrink-0 text-center">{t.status === 'done' ? '✓' : t.status === 'doing' ? '…' : '○'}</span>
                  <span className={t.status === 'done' ? 'line-through text-subtle-dim' : 'text-white'}>{t.text}</span>
                </div>
              ))}
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); if (!taskDraft.trim()) return; setTasks((prev) => [...prev, { id: crypto.randomUUID(), text: taskDraft.trim(), done: false }]); setTaskDraft(''); }} className="flex gap-1.5">
            <input value={taskDraft} onChange={(e) => setTaskDraft(e.target.value)} placeholder="Add workspace task…"
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand" />
            <button type="submit" disabled={!taskDraft.trim()} className="cursor-pointer rounded-lg border-0 bg-brand px-2.5 py-1.5 text-xs font-medium text-brand-on disabled:opacity-40">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </form>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
            {tasks.length === 0 ? <EmptyState compact title="No tasks" hint="Track steps for this coding session." /> : tasks.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-2 text-xs">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={t.done} onChange={() => setTasks((prev) => prev.map((x) => x.id === t.id ? { ...x, done: !x.done } : x))} className="accent-brand" />
                  <span className={`truncate ${t.done ? 'line-through text-subtle-dim' : 'text-white'}`}>{t.text}</span>
                </label>
                <button type="button" aria-label="Delete task" onClick={() => setTasks((prev) => prev.filter((x) => x.id !== t.id))}
                  className="cursor-pointer border-0 bg-transparent p-1 text-subtle hover:text-red-300">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'terminal' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <Terminal files={files} />
        </div>
      )}
    </aside>
  );
}
