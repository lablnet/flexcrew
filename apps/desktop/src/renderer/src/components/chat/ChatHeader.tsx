import { useChatTitles } from '../../hooks/useChatTitles.js';
import { useInlineEdit } from '../../hooks/useInlineEdit.js';
import { Split } from 'lucide-react';
import { dispatchAppCommand } from '../../lib/appCommands.js';
import { SideChatLauncher } from '../sideChat/SideChatLauncher.js';
import { useTokenUsageVisibility } from '../../hooks/useTokenUsageVisibility.js';
import { useVmBadge } from '../../hooks/useVmStatus.js';
import { ChatSyncControl } from './ChatSyncControl.js';
import { BackgroundBrowserChip } from './BackgroundBrowserChip.js';
import { RemoteMachineBadge } from './RemoteMachineBadge.js';
import { PanelRail } from '../dock/PanelRail.js';
import { IncognitoButton } from './IncognitoButton.js';
import { useIncognito } from '../../contexts/IncognitoContext.js';
import { INCOGNITO_COPY } from '../../lib/incognito.js';
import { CONTEXT_COMMAND } from '../../lib/slashCommands.js';
import { useShowContext } from '../../hooks/useShowContext.js';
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
  /** Something in this chat already needed the VM and was turned away (`useChatNeededVm`). */
  vmNeeded?: boolean;
  onModeChange: (mode: AgentMode) => void;
  onConnectFolders?: () => void;
  previewOpen?: boolean;
  onTogglePreview?: () => void;
  deliverablesCount?: number;
  remote?: { machine: string; folder: string };
  /** Opens the panel beside the chat; set while that panel is closed. */
  onOpenPanel?: () => void;
}

/** Small circular gauge for context usage; color comes from the surrounding text color. */
function UsageRing({ percent, className }: { percent: number; className: string }) {
  const radius = 7;
  const circumference = 2 * Math.PI * radius;
  const filled = Math.min(100, Math.max(0, percent)) / 100 * circumference;
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" className={className} aria-hidden="true">
      <circle cx="10" cy="10" r={radius} fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
      <circle cx="10" cy="10" r={radius} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
        strokeDasharray={`${filled} ${circumference}`} transform="rotate(-90 10 10)" />
    </svg>
  );
}

function usageColor(percent: number): string {
  if (percent >= 85) return 'text-red-400';
  if (percent >= 55) return 'text-amber-400';
  return 'text-emerald-400';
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
  vmNeeded = false,
  onConnectFolders,
  previewOpen = false,
  onTogglePreview,
  deliverablesCount = 0,
  remote,
  onOpenPanel,
}: ChatHeaderProps) {
  const { used, total, remaining, percent } = contextUsage;
  const showTokenUsage = useTokenUsageVisibility();
  const { titleFor, rename } = useChatTitles();
  const fallbackTitle = sessionName.replace(/-/g, ' ');
  const title = useInlineEdit(titleFor(sessionName, fallbackTitle), next => { void rename(sessionName, next === fallbackTitle ? '' : next); });
  const vmOffline = useVmBadge(vmStatus, agentMode, vmNeeded);
  const contextCard = useShowContext();
  // An incognito chat has no saved entry to rename (renaming would save one).
  const incognito = useIncognito();
  /** The chat has a panel beside it that holds its tools. */
  const hasPanel = agentMode === 'build' || agentMode === 'cowork';
  const windowSource = contextUsage.contextWindowSource;
  const sourceDescription = windowSource === 'provider' ? 'Provider-reported context limit'
    : windowSource === 'override' ? 'Context limit from Settings override'
    : windowSource === 'model-default' ? 'Estimated limit from built-in model defaults'
    : 'Model limit unavailable; using an estimated fallback. Set a context window override in Settings if needed.';

  // Reference variables to satisfy TypeScript check
  void projectRoot;
  void connectedDirs;
  void onConnectFolders;
  void folderLabel;

  return (
    <header className="chat-header app-drag flex shrink-0 items-center justify-between gap-4 px-6 py-3">
      <div className="min-w-[6rem] flex-1">
        <div className="flex min-w-0 items-center gap-4">
          <div className="min-w-0">
            {incognito.active ? (
              <h2 className="m-0 truncate text-sm font-semibold text-white">{INCOGNITO_COPY.title}</h2>
            ) : coworkProjectName ? (
              <h2 className="text-sm font-semibold text-white">{coworkProjectName}</h2>
            ) : title.editing ? (
              <input
                autoFocus
                value={title.draft}
                aria-label="Chat title"
                maxLength={80}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => title.setDraft(e.target.value)}
                onBlur={title.commit}
                onKeyDown={(e) => { if (e.key === 'Enter') title.commit(); else if (e.key === 'Escape') title.cancel(); }}
                className="w-72 max-w-full rounded-md border border-brand/50 bg-surface-input px-2 py-1 text-sm font-semibold text-white outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={title.start}
                title="Click to rename"
                className="-mx-2 max-w-[calc(100%+1rem)] cursor-text truncate rounded-md border-0 bg-transparent px-2 py-1 text-left text-sm font-semibold text-white transition hover:bg-white/[0.06]"
              >
                {titleFor(sessionName, fallbackTitle)}
              </button>
            )}
            {coworkProjectName && !incognito.active && (
              <p className="text-2xs text-subtle">Cowork project · separate chat</p>
            )}
          </div>
        </div>
      </div>
        <div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2">
          <IncognitoButton />
          {/* Code and Cowork chats keep these in the panel beside the chat; the header holds only the status. */}
          {!hasPanel && remote && <RemoteMachineBadge machine={remote.machine} folder={remote.folder} />}
          {!hasPanel && <BackgroundBrowserChip sessionName={sessionName} />}
          <ChatSyncControl sessionName={sessionName} />
          {!hasPanel && <SideChatLauncher />}
          {!hasPanel && onTogglePreview && (
            <button type="button" onClick={onTogglePreview} aria-pressed={previewOpen} title={previewOpen ? 'Hide Deliverables / Artifacts' : 'Show Deliverables / Artifacts'}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-0 px-2 py-1.5 text-xs font-medium transition ${previewOpen ? 'bg-brand/20 text-brand-lighter ring-1 ring-brand/30' : 'bg-transparent text-subtle hover:bg-white/[0.06] hover:text-white'}`}>
              <Split className="h-4 w-4 shrink-0" />
              <span className="chat-header-wide whitespace-nowrap">Deliverables</span>
              {deliverablesCount > 0 && (
                <span className="rounded-full bg-brand/25 px-1.5 text-3xs leading-4 text-brand-lighter">{deliverablesCount}</span>
              )}
            </button>
          )}
          {vmOffline && (
            <button
              type="button"
              onClick={() => dispatchAppCommand({ type: 'open-settings', section: 'virtual-machines' })}
              aria-label="VM offline. Open virtual machine settings"
              title={vmOffline.title}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-2 py-1 text-xs font-medium text-red-400 transition hover:bg-red-500/10"
            >
              <span className="h-2 w-2 rounded-full bg-red-400" />
              <span className="chat-header-wide whitespace-nowrap">{vmOffline.label}</span>
            </button>
          )}
          {showTokenUsage && (
            <button
              type="button"
              onClick={contextCard.show}
              disabled={!contextCard.available}
              aria-label={`Context ${percent.toFixed(0)}% used. Show what is using it`}
              className="flex cursor-pointer items-center rounded-lg border-0 bg-transparent p-1 transition hover:bg-white/[0.06] disabled:cursor-default disabled:hover:bg-transparent"
              title={`${model}\nEstimated context usage: ${used.toLocaleString()} used · ${remaining.toLocaleString()} remaining · ${total.toLocaleString()} total (${percent.toFixed(0)}%)\n${sourceDescription}\nIncludes conversation, system instructions and tool definitions. This is not billing usage.\n${contextCard.available ? `Click to run ${CONTEXT_COMMAND}: it shows what is using the context.` : `${CONTEXT_COMMAND} is available when the chat is not working.`}`}
            >
              <UsageRing percent={percent} className={usageColor(percent)} />
            </button>
          )}
          {onOpenPanel && <PanelRail onOpen={onOpenPanel} />}
        </div>
    </header>
  );
}
