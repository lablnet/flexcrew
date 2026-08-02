import { Server } from 'lucide-react';

/** Header badge for a chat whose folder is on another machine: files and commands run there, not on this computer. */
export function RemoteMachineBadge({ machine, folder }: { machine: string; folder: string }) {
  return (
    <div
      role="status"
      aria-label="Remote machine"
      title={`This chat works on ${machine}, in ${folder}. Files and commands run there.`}
      className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-lg bg-brand/10 px-2 py-1 text-xs font-medium text-brand-lightest"
    >
      <Server className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{machine}</span>
    </div>
  );
}
