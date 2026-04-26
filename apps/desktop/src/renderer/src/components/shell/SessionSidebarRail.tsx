import { PanelLeftOpen } from 'lucide-react';

interface SessionSidebarRailProps {
  onExpand: () => void;
}

export function SessionSidebarRail({ onExpand }: SessionSidebarRailProps) {
  return (
    <div className="shrink-0 flex flex-col items-center py-3 px-1 border-r border-white/[0.06] bg-[#141416] w-10">
      <button
        type="button"
        onClick={onExpand}
        title="Show sidebar"
        className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
      >
        <PanelLeftOpen className="h-4 w-4" />
      </button>
    </div>
  );
}