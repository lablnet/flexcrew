import { ArrowLeft, FileCode, PanelRightOpen, X } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog } from '@flexcrew/ui';
import { useFilesPage } from '../../hooks/useFilesPage.js';
import { OpenFileEditors } from './OpenFileEditors.js';

interface FilesPageProps {
  /** Move the open files into the dock beside the chat. Absent where the chat has no dock. */
  onDock?: () => void;
}

/**
 * The file viewer as a full in-app page, like Settings: the open files on the left, the editor
 * on the right. The app stays mounted beneath it, so the chat keeps working.
 */
export function FilesPage({ onDock }: FilesPageProps) {
  const page = useFilesPage();
  const { tabs } = page;
  return (
    <div className="absolute inset-0 z-40 flex min-h-0 bg-surface-sidebar text-white" role="region" aria-label="Files">
      <nav aria-label="Open files" className="flex w-64 shrink-0 flex-col overflow-y-auto border-r border-white/[0.06] px-4 pb-4 pt-10">
        <button type="button" onClick={page.leave} aria-label="Back to app" title="Back (Esc)"
          className="mb-4 flex w-fit cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-2 py-1.5 text-sm text-subtle transition hover:bg-white/[0.06] hover:text-white">
          <ArrowLeft className="h-4 w-4" />Back to app
        </button>
        <h1 className="m-0 mb-3 px-2 text-2xl font-semibold text-white">Files</h1>
        <ul className="m-0 list-none space-y-0.5 p-0">
          {tabs.paths.map(path => (
            <li key={path} className={`flex items-center rounded-lg ${path === tabs.active ? 'bg-white/[0.08] text-white' : 'text-subtle-light hover:bg-white/[0.05] hover:text-white'}`}>
              <button type="button" aria-current={path === tabs.active ? 'page' : undefined} title={path} onClick={() => tabs.activate(path)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 border-0 bg-transparent px-3 py-2 text-left text-sm text-inherit">
                <FileCode className="h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
                <span className="truncate">{tabs.labels[path]}</span>
                {tabs.dirty.includes(path) && <span role="img" aria-label="Unsaved changes" className="size-1.5 shrink-0 rounded-full bg-amber-300" />}
              </button>
              <button type="button" aria-label={`Close ${tabs.labels[path]}`} title="Close this file" onClick={() => tabs.close(path)}
                className="mr-1.5 grid size-6 shrink-0 cursor-pointer place-items-center rounded border-0 bg-transparent text-subtle hover:bg-white/[0.1] hover:text-white"><X size={13} /></button>
            </li>
          ))}
        </ul>
        {onDock && (
          <button type="button" onClick={onDock} title="Keep the files open beside the chat"
            className="mt-4 flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-xs text-subtle transition hover:bg-white/[0.08] hover:text-white">
            <PanelRightOpen className="h-3.5 w-3.5" />Dock beside chat
          </button>
        )}
      </nav>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <OpenFileEditors tabs={tabs} onClose={tabs.close} />
      </main>
      <AppDialog
        open={page.confirming}
        onOpenChange={open => { if (!open) page.keepEditing(); }}
        title="Unsaved changes"
        description={page.confirmText}
        footer={
          <>
            <Button variant="outline" onClick={page.keepEditing}>Keep editing</Button>
            <Button variant="destructive" onClick={page.dropAndLeave}>Drop changes and leave</Button>
          </>
        }
      >
        {null}
      </AppDialog>
    </div>
  );
}
