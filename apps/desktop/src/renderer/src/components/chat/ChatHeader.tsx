import { Cpu, PanelRight } from 'lucide-react';
import { TopBar } from '@lablnet/ui';
import type { ContextUsage } from '@flexcrew/core/types/core.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';

interface ChatHeaderProps {
  sessionName: string;
  model: string;
  contextUsage: ContextUsage;
  agentMode: AgentMode;
  projectRoot: string;
  connectedDirs: string[];
  coworkProjectName?: string;
  vmStatus: { ready: boolean; message: string; backend?: string };
  onModeChange: (mode: AgentMode) => void;
  onConnectFolders?: () => void;
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1)}M`.replace('.0M', 'M');
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1)}K`.replace('.0K', 'K');
  }
  return String(n);
}

function usageColor(percent: number): string {
  if (percent >= 85) return 'text-red-400';
  if (percent >= 55) return 'text-amber-400';
  return 'text-green-400';
}

function folderLabel(absPath: string): string {
  const parts = absPath.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? absPath;
}

export function ChatHeader({
  sessionName,
  model,
  contextUsage,
  projectRoot,
  connectedDirs,
  coworkProjectName,
  vmStatus,
  onConnectFolders,
  sidebarOpen = true,
  onToggleSidebar,
}: ChatHeaderProps) {
  const shortModel = model.includes(':') ? model.split(':').slice(1).join(':') : model;
  const { used, total, remaining, percent } = contextUsage;

  // Reference variables to satisfy TypeScript check
  void projectRoot;
  void connectedDirs;
  void vmStatus;
  void onConnectFolders;
  void folderLabel;

  return (
    <TopBar
      className="h-auto shrink-0 border-b border-white/[0.06] bg-surface-elevated/50 px-6 py-3.5 backdrop-blur-sm"
      leftContent={(
        <div className="flex items-center gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">
              {coworkProjectName ?? sessionName.replace(/-/g, ' ')}
            </h2>
            {coworkProjectName && (
              <p className="text-2xs text-subtle">Cowork project · separate chat</p>
            )}
          </div>
        </div>
      )}
      rightContent={(
        <div className="flex items-center gap-3">
          {vmStatus && (
            <div
              className="flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/[0.06]"
              title={vmStatus.message}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  vmStatus.ready ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.5)]' : 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.5)]'
                }`}
              />
              <span className="text-xs font-medium text-subtle">
                {vmStatus.ready ? (vmStatus.backend ? `VM: ${vmStatus.backend}` : 'VM Connected') : 'VM Offline'}
              </span>
            </div>
          )}
          <div
            className="flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/[0.06]"
            title={`${used.toLocaleString()} used · ${remaining.toLocaleString()} remaining · ${total.toLocaleString()} total`}
          >
            <span className={`text-xs font-medium tabular-nums ${usageColor(percent)}`}>
              {formatTokens(used)} / {formatTokens(total)}
            </span>
            <span className="text-2xs text-subtle-dim">({percent.toFixed(0)}%)</span>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/[0.06]">
            <Cpu className="h-3.5 w-3.5 text-brand-light" />
            <span className="max-w-[200px] truncate text-xs text-subtle">{shortModel}</span>
          </div>
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-pressed={sidebarOpen}
              title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              className={`p-1.5 rounded-lg transition cursor-pointer border-0 ${
                sidebarOpen
                  ? 'bg-white/[0.08] text-white'
                  : 'bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <PanelRight className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    />
  );
}