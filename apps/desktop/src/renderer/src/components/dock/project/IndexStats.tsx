import type { CodeIndexStatus } from '@flexcrew/core/services/codeIndex/types.js';
import { formatBytes } from '../../../lib/codeIndexView.js';

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-white/[0.04] px-3 py-2">
      <div className="truncate text-xs text-subtle">{label}</div>
      <div className="truncate text-lg font-medium" title={value}>{value}</div>
    </div>
  );
}

/** Files, symbols and the size of the cache, side by side. */
export function IndexStats({ status }: { status: CodeIndexStatus }) {
  return (
    <div className="grid grid-cols-3 gap-2" aria-label="Index size">
      <Tile label="Files" value={status.files.toLocaleString()} />
      <Tile label="Symbols" value={status.symbols.toLocaleString()} />
      <Tile label="On disk" value={formatBytes(status.diskBytes)} />
    </div>
  );
}
