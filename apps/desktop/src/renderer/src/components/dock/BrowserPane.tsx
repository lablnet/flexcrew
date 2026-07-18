import { X } from 'lucide-react';
import { DataHubBrowserPane } from '../datahub/DataHubBrowserPane.js';

/** Browser still has no DataHub catalog to refresh here; a stable no-op keeps the pane's props steady. */
const noop = () => {};

interface BrowserPaneProps {
  sessionName: string;
  /** Something covers the app (an approval, a dialog), or the pane is behind another tab. */
  covered: boolean;
  onClose: () => void;
}

/**
 * The chat's browser as a pane in the dock: the same page, profile and tabs the side panel shows
 * (one `DataHubBrowserPane` per chat is ever mounted: App shows it here or in the side panel).
 */
export function BrowserPane({ sessionName, covered, onClose }: BrowserPaneProps) {
  const close = (
    <button type="button" onClick={onClose} aria-label="Close browser pane" title="Close this pane (the page keeps working)"
      className="grid h-7 w-7 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-subtle transition hover:bg-red-500/20 hover:text-red-300">
      <X className="h-4 w-4" />
    </button>
  );
  return (
    <div data-docked="true" data-pane="browser" className="flex h-full min-h-0 flex-col bg-surface-sidebar">
      <DataHubBrowserPane sessionName={sessionName} covered={covered} onCatalogChange={noop} windowControls={close} />
    </div>
  );
}
