import { FileViewerModal } from '../modals/FileViewerModal.js';
import type { useFileTabs } from '../../hooks/useFileTabs.js';

interface OpenFileEditorsProps {
  tabs: ReturnType<typeof useFileTabs>;
  /** Close one file (its own close button). */
  onClose: (path: string) => void;
}

/**
 * One editor per open file, stacked: all stay mounted (the ones behind are only hidden), so each
 * keeps its own text and unsaved changes. Shared by the docked File pane and the Files page.
 */
export function OpenFileEditors({ tabs, onClose }: OpenFileEditorsProps) {
  return (
    <div className="relative min-h-0 flex-1">
      {tabs.paths.map(path => (
        <div key={path} hidden={path !== tabs.active} className="h-full">
          <FileViewerModal docked filePath={path} label={`File ${tabs.labels[path]}`} onClose={() => onClose(path)}
            onChangesState={tabs.changesHandler(path)} />
        </div>
      ))}
    </div>
  );
}
