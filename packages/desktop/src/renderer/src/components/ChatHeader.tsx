import { Cpu, Hammer, Briefcase } from 'lucide-react';
import { TopBar } from '@lablnet/ui';
import type { ContextUsage } from '@agentbuild/core/types/core.js';
import type { AgentMode } from '@agentbuild/core/types/agent.js';

interface ChatHeaderProps {
  sessionName: string;
  model: string;
  contextUsage: ContextUsage;
  agentMode: AgentMode;
  projectRoot: string;
  connectedDirs: string[];
  coworkProjectName?: string;
  vmStatus: { ready: boolean; message: string };
  onModeChange: (mode: AgentMode) => void;
  onConnectFolders?: () => void;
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
  if (percent >= 85) return 'text-[#f87171]';
  if (percent >= 55) return 'text-[#fbbf24]';
  return 'text-[#4ade80]';
}

function folderLabel(absPath: string): string {
  const parts = absPath.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? absPath;
}

export function ChatHeader({
  sessionName,
  model,
  contextUsage,
  agentMode,
  projectRoot,
  connectedDirs,
  coworkProjectName,
  vmStatus,
  onModeChange,
  onConnectFolders,
}: ChatHeaderProps) {
  const shortModel = model.includes(':') ? model.split(':').slice(1).join(':') : model;
  const { used, total, remaining, percent } = contextUsage;

  return (
    <TopBar
      className="h-auto shrink-0 border-b border-white/[0.06] bg-[#12121a]/50 px-6 py-3.5 backdrop-blur-sm"
      leftContent={(
        <div className="flex items-center gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">
              {coworkProjectName ?? sessionName.replace(/-/g, ' ')}
            </h2>
            {coworkProjectName && (
              <p className="text-[10px] text-[#8b8b9a]">Cowork project · separate chat</p>
            )}
          </div>
          <div className="flex rounded-lg bg-white/[0.04] p-0.5 ring-1 ring-white/[0.06]">
            <button
              type="button"
              onClick={() => onModeChange('build')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                agentMode === 'build'
                  ? 'bg-[#818cf8]/20 text-[#a5b4fc]'
                  : 'text-[#6b6b7b] hover:text-[#8b8b9a]'
              }`}
            >
              <Hammer className="h-3 w-3" />
              Build
            </button>
            <button
              type="button"
              onClick={() => onModeChange('cowork')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                agentMode === 'cowork'
                  ? 'bg-[#818cf8]/20 text-[#a5b4fc]'
                  : 'text-[#6b6b7b] hover:text-[#8b8b9a]'
              }`}
            >
              <Briefcase className="h-3 w-3" />
              Cowork
            </button>
          </div>
          {agentMode === 'cowork' && (
            <>
              <span
                className={`text-[10px] ${vmStatus.ready ? 'text-[#4ade80]' : 'text-[#fbbf24]'}`}
                title={vmStatus.message}
              >
                VM {vmStatus.ready ? 'ready' : 'unavailable'}
                {vmStatus.backend ? ` (${vmStatus.backend})` : ''}
              </span>
              <span className="text-[10px] text-[#6b6b7b]" title={projectRoot}>
                Root: {folderLabel(projectRoot)}
              </span>
              {connectedDirs.length > 0 && (
                <span
                  className="max-w-[180px] truncate text-[10px] text-[#8b8b9a]"
                  title={connectedDirs.join('\n')}
                >
                  +{connectedDirs.length} folder{connectedDirs.length !== 1 ? 's' : ''}:{' '}
                  {connectedDirs.map(folderLabel).join(', ')}
                </span>
              )}
              {onConnectFolders && (
                <button
                  type="button"
                  onClick={onConnectFolders}
                  className="text-[10px] text-[#818cf8] hover:underline"
                >
                  + connect folder
                </button>
              )}
            </>
          )}
        </div>
      )}
      rightContent={(
        <div className="flex items-center gap-3">
          <div
            className="flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/[0.06]"
            title={`${used.toLocaleString()} used · ${remaining.toLocaleString()} remaining · ${total.toLocaleString()} total`}
          >
            <span className={`text-xs font-medium tabular-nums ${usageColor(percent)}`}>
              {formatTokens(used)} / {formatTokens(total)}
            </span>
            <span className="text-[10px] text-[#6b6b7b]">({percent.toFixed(0)}%)</span>
          </div>
          <div className="flex items-center gap-2 rounded-full bg-white/[0.04] px-3 py-1.5 ring-1 ring-white/[0.06]">
            <Cpu className="h-3.5 w-3.5 text-[#818cf8]" />
            <span className="max-w-[200px] truncate text-xs text-[#8b8b9a]">{shortModel}</span>
          </div>
        </div>
      )}
    />
  );
}