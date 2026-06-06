import { useState, useCallback, type MouseEvent as ReactMouseEvent } from 'react';
import { ChevronDown, ChevronUp, Globe, X } from 'lucide-react';
import { DataHubBrowserPane } from '../../datahub/DataHubBrowserPane.js';

interface SidebarBrowserSectionProps {
  sessionName: string;
  browserOpen: boolean;
  browserCovered?: boolean;
  onToggleBrowser?: () => void;
  defaultHeight?: number;
}

/**
 * Reusable, collapsible and vertically-resizable browser container for sidebars (Cowork, Code, etc.).
 */
export function SidebarBrowserSection({
  sessionName,
  browserOpen,
  browserCovered = false,
  onToggleBrowser,
  defaultHeight = 400,
}: SidebarBrowserSectionProps) {
  const [browserCollapsed, setBrowserCollapsed] = useState(false);
  const [browserHeight, setBrowserHeight] = useState(defaultHeight);
  const [resizing, setResizing] = useState(false);

  const handleResizeStart = useCallback(
    (e: ReactMouseEvent) => {
      e.preventDefault();
      setResizing(true);
      const startY = e.clientY;
      const startHeight = browserHeight;

      const onMouseMove = (moveEvent: MouseEvent) => {
        const delta = moveEvent.clientY - startY;
        setBrowserHeight(Math.max(160, Math.min(800, startHeight + delta)));
      };

      const onMouseUp = () => {
        setResizing(false);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [browserHeight]
  );

  if (!browserOpen || !sessionName) return null;

  return (
    <div className="shrink-0 border-b border-white/[0.08] bg-surface-sidebar flex flex-col">
      <div className="flex items-center justify-between px-3 py-2 bg-white/[0.02] border-b border-white/[0.06]">
        <div className="flex items-center gap-2">
          <Globe className="h-3.5 w-3.5 text-brand-light" />
          <span className="text-xs font-medium text-white">Browser</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setBrowserCollapsed((v) => !v)}
            title={browserCollapsed ? 'Expand browser view' : 'Collapse browser view'}
            className="p-1 rounded text-subtle hover:text-white hover:bg-white/[0.06] transition cursor-pointer border-0 bg-transparent"
          >
            {browserCollapsed ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </button>
          {onToggleBrowser && (
            <button
              type="button"
              onClick={onToggleBrowser}
              title="Close browser"
              className="p-1 rounded text-subtle hover:text-white hover:bg-white/[0.06] transition cursor-pointer border-0 bg-transparent"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
      <div
        className="w-full overflow-hidden"
        style={{
          height: browserCollapsed ? 0 : browserHeight,
          display: browserCollapsed ? 'none' : 'flex',
          flexDirection: 'column',
        }}
      >
        <DataHubBrowserPane
          sessionName={sessionName}
          covered={browserCovered || browserCollapsed}
          onCatalogChange={() => {}}
        />
      </div>
      {!browserCollapsed && (
        <div
          onMouseDown={handleResizeStart}
          className={`h-2 w-full cursor-row-resize bg-transparent hover:bg-indigo-500/30 transition-colors flex items-center justify-center ${
            resizing ? 'bg-indigo-500/50' : ''
          }`}
          title="Drag to resize browser height"
        >
          <div className="w-8 h-1 rounded-full bg-white/20" />
        </div>
      )}
    </div>
  );
}

