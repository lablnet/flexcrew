import { PanelRight, Split } from 'lucide-react';
import { useContext } from 'react';
import { SideChatLauncher, SideChatLauncherContext } from '../sideChat/SideChatLauncher.js';
import { useTokenUsageVisibility } from '../../hooks/useTokenUsageVisibility.js';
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
  previewOpen?: boolean;
  onTogglePreview?: () => void;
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
  previewOpen = false,
  onTogglePreview,
}: ChatHeaderProps) {
  const { used, total, remaining, percent } = contextUsage;
  const showTokenUsage = useTokenUsageVisibility();
  const sideOpen = useContext(SideChatLauncherContext)?.open ?? false;
  const windowSource = contextUsage.contextWindowSource;
  const sourceDescription = windowSource === 'provider' ? 'Provider-reported context limit'
    : windowSource === 'override' ? 'Context limit from Settings override'
    : windowSource === 'model-default' ? 'Estimated limit from built-in model defaults'
    : 'Model limit unavailable; using an estimated fallback. Set a context window override in Settings if needed.';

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
          <SideChatLauncher />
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
              <span className={`whitespace-nowrap text-xs font-medium text-subtle ${sideOpen ? 'hidden xl:inline' : ''}`}>
                {vmStatus.ready ? (vmStatus.backend ? `VM: ${vmStatus.backend}` : 'VM Connected') : 'VM Offline'}
              </span>
            </div>
          )}
          {showTokenUsage && <div
            aria-label="Token usage"
            className={`items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/[0.06] ${sideOpen ? 'hidden xl:flex' : 'flex'}`}
            title={`${model}\nEstimated context usage: ${used.toLocaleString()} used · ${remaining.toLocaleString()} remaining · ${total.toLocaleString()} total\n${sourceDescription}\nIncludes conversation, system instructions and tool definitions. This is not billing usage.`}
          >
            <span className={`text-xs font-medium tabular-nums ${usageColor(percent)}`}>
              ~{formatTokens(used)} / {windowSource !== 'provider' && windowSource !== 'override' ? '~' : ''}{formatTokens(total)}
            </span>
            <span className="text-2xs text-subtle-dim">({percent.toFixed(0)}%)</span>
          </div>}
          {onTogglePreview && (
            <button
              type="button"
              onClick={onTogglePreview}
              aria-pressed={previewOpen}
              title={previewOpen ? 'Hide Artifact Preview' : 'Show Artifact Preview'}
              className={`p-1.5 rounded-lg transition cursor-pointer border-0 ${
                previewOpen
                  ? 'bg-brand/20 text-brand-lighter ring-1 ring-brand/30'
                  : 'bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Split className="h-4 w-4" />
            </button>
          )}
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
