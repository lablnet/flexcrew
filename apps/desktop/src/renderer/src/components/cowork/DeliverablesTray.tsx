/**
 * Sidebar tray listing finished deliverables from outputs/.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
import { FileOutput } from 'lucide-react';
import type { DeliverableFile } from '../../../../shared/types.js';

interface DeliverablesTrayProps {
  files: DeliverableFile[];
  agentMode: string;
}

export function DeliverablesTray({ files, agentMode }: DeliverablesTrayProps) {
  if (agentMode !== 'cowork' || files.length === 0) return null;

  return (
    <div className="border-t border-white/[0.06] px-3 py-3">
      <span className="mb-2 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        <FileOutput className="h-3 w-3" />
        Deliverables
      </span>
      <ul className="flex flex-col gap-0.5">
        {files.slice(0, 8).map((f) => (
          <li key={f.path} className="truncate text-xs text-muted-foreground" title={f.path}>
            {f.name}
          </li>
        ))}
      </ul>
    </div>
  );
}