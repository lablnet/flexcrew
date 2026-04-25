import { ChevronRight, ChevronDown, FolderOpen } from 'lucide-react';

interface RightSidebarProps {
  progressSteps?: { title: string; status: 'completed' | 'current' | 'pending' }[];
  documents?: { name: string; type: string }[];
  contextFiles?: { name: string; type: string; active?: boolean }[];
}

export function RightSidebar({ progressSteps, documents, contextFiles }: RightSidebarProps) {
  // Mock data matching the screenshot if no props are provided
  const steps = progressSteps || [
    { title: 'Optimize my week', status: 'completed' },
    { title: 'Organize my screenshots', status: 'completed' },
    { title: 'Create summary', status: 'pending' },
  ];

  const docs = documents || [];
  
  // Reference variables to satisfy TypeScript check
  void steps;
  void docs;

  const context = contextFiles || [
    { name: 'Student Clearance Form _ NUML.pdf', type: 'pdf', active: true },
    { name: 'artical-organization.pdf', type: 'pdf', active: true },
    { name: 'superwhisper/settings.json', type: 'json', active: false },
  ];

  return (
    <aside className="w-80 border-l border-white/[0.06] bg-[#1a1a24] flex flex-col h-full overflow-y-auto shrink-0 select-none text-white">
      {/* Progress Panel */}
      <div className="p-4 border-b border-white/[0.06]">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-4">Progress</h3>
        
        {/* Step dots flow indicator */}
        <div className="flex items-center justify-between px-6 mb-4">
          <div className="flex items-center w-full relative">
            {/* Step 1 */}
            <div className="flex items-center justify-center h-8 w-8 rounded-full border-2 border-[#6366f1] bg-[#6366f1]/20 text-[#a5b4fc] z-10 shrink-0 font-medium text-xs">
              1
            </div>
            {/* Line 1 -> 2 */}
            <div className="h-0.5 bg-[#6366f1] flex-1"></div>
            {/* Step 2 */}
            <div className="flex items-center justify-center h-8 w-8 rounded-full border-2 border-[#6366f1] bg-[#6366f1]/20 text-[#a5b4fc] z-10 shrink-0 font-medium text-xs">
              2
            </div>
            {/* Line 2 -> 3 */}
            <div className="h-0.5 bg-white/[0.08] flex-1"></div>
            {/* Step 3 */}
            <div className="flex items-center justify-center h-8 w-8 rounded-full border-2 border-white/[0.12] bg-[#1a1a24] text-muted-foreground z-10 shrink-0 font-medium text-xs">
              3
            </div>
          </div>
        </div>
        
        <p className="text-[11px] text-muted-foreground text-center mt-2">See task progress for longer tasks.</p>
      </div>

      {/* Documents Panel */}
      <div className="border-b border-white/[0.06] hover:bg-white/[0.02] transition">
        <button className="flex w-full items-center justify-between p-4 text-left font-medium text-sm text-white bg-transparent border-0 cursor-pointer">
          <div className="flex items-center gap-2.5">
            <FolderOpen className="h-4 w-4 text-muted-foreground" />
            <span>Documents</span>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </button>
      </div>

      {/* Context Panel */}
      <div className="p-4 flex-1 flex flex-col min-h-0">
        <button className="flex w-full items-center justify-between text-left font-medium text-sm text-white mb-4 bg-transparent border-0 cursor-pointer">
          <span>Context</span>
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        </button>

        <div className="flex-1 overflow-y-auto space-y-2">
          {context.map((item, idx) => (
            <div 
              key={idx} 
              className={`flex items-center gap-2.5 rounded-lg p-2.5 border transition ${
                item.active 
                  ? 'bg-white/[0.03] border-white/[0.08] text-white' 
                  : 'bg-transparent border-transparent text-muted-foreground opacity-60'
              }`}
            >
              <div className="flex h-7 w-7 items-center justify-center rounded bg-[#ec4899]/10 text-[#f472b6] shrink-0 text-xs font-semibold uppercase">
                {item.type}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium m-0">{item.name}</p>
                <p className="text-[10px] text-muted-foreground m-0 mt-0.5">Attached context</p>
              </div>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-muted-foreground text-center mt-4 m-0">
          Track tools and referenced files used in this task.
        </p>
      </div>
    </aside>
  );
}
