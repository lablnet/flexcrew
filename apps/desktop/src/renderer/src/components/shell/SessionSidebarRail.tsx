import { PanelLeftOpen, Settings } from 'lucide-react';

interface SessionSidebarRailProps {
  onExpand: () => void;
  onOpenSettings?: () => void;
}

export function SessionSidebarRail({ onExpand, onOpenSettings }: SessionSidebarRailProps) {
  return (
    <div className="shrink-0 flex flex-col h-full min-h-0 items-center w-10 border-r border-white/[0.06] bg-surface-sidebar">
      <div className="flex-1 min-h-0" />
      <button type="button" onClick={onOpenSettings} aria-label="Settings" className="mb-3 p-1.5 text-muted-foreground hover:text-white"><Settings className="h-4 w-4" /></button>
      <button
        type="button"
        onClick={onExpand}
        title="Show sidebar"
        className="shrink-0 mb-3 p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
      >
        <PanelLeftOpen className="h-4 w-4" />
      </button>
    </div>
  );
}
