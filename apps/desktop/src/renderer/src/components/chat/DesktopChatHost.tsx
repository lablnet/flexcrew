import { useMemo, type ReactNode, type RefObject } from 'react';
import { Loader2, Settings2, Square, Volume2, VolumeX } from 'lucide-react';
import { localAgentCatalog } from '@flexcrew/core/services/settings/types.js';
import { errorOpensModelSettings } from '@flexcrew/core/services/llm/providerErrors.js';
import { ChatHostProvider, messageActionButtonClass, type ChatHostApi } from '@flexcrew/ui';
import { useFileViewer } from '../../contexts/FileViewerContext.js';
import { useTerminalController } from '../../contexts/TerminalContext.js';
import { useReadAloud } from '../../hooks/useReadAloud.js';
import { useReadAloudHighlight } from '../../hooks/useReadAloudHighlight.js';
import { InlineMermaidBlock } from '../diagram/InlineMermaidBlock.js';
import { renderChatCard } from '../cards/renderChatCard.js';
import { dispatchAppCommand } from '../../lib/appCommands.js';
import { useChatPullRequestLists } from '../../hooks/useChatPullRequests.js';
import { pullRequestLinkLookup } from '../../lib/chatPullRequests.js';

/** Speaker button: reads the message aloud, or stops it while it's playing. */
function ReadAloudButton({ text }: { text: string }) {
  const { status, error, disabled, title, toggle } = useReadAloud(text);
  return (
    <button type="button" onClick={toggle} disabled={disabled} title={title} aria-label={title}
      className={`${messageActionButtonClass} disabled:cursor-not-allowed disabled:opacity-50`}>
      {status === 'loading' ? <><Loader2 className="h-3 w-3 animate-spin" />Stop</>
        : status === 'playing' ? <><Square className="h-3 w-3 fill-current" />Stop</>
          : error ? <><VolumeX className="h-3 w-3 text-amber-300" />Read aloud</>
            : <><Volume2 className="h-3 w-3" />Read aloud</>}
    </button>
  );
}

/** "Open settings" under a failed turn whose explanation points to the model settings. */
function ErrorAction({ error }: { error: string }) {
  if (!errorOpensModelSettings(error)) return null;
  return (
    <button type="button" onClick={openModelSettings}
      className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-400/40 bg-transparent px-2.5 py-1 text-xs font-medium text-red-200 transition hover:bg-red-500/15">
      <Settings2 className="h-3 w-3" />Open settings
    </button>
  );
}

const openModelSettings = () => dispatchAppCommand({ type: 'open-settings', section: 'providers' });

/** Mounts the highlight hook beside a reply; renders nothing itself. */
function ReadAloudHighlight({ targetRef, text }: { targetRef: RefObject<HTMLElement | null>; text: string }) {
  useReadAloudHighlight(targetRef, text);
  return null;
}

const renderMermaid = (source: string) => <InlineMermaidBlock source={source} />;

const modelLabel = (model: string) =>
  localAgentCatalog.find(agent => model.startsWith(`${agent.id}:`))?.name ?? model.slice(model.indexOf(':') + 1);

const readAttachmentPreview = async (storedPath: string) => (await window.agentApi.readAttachmentPreview(storedPath)).dataUrl ?? null;

/**
 * Gives the shared chat components the desktop's file viewer, diagrams, voice, attachment previews
 * and, in chats that have a terminal (`canRunCommands`), the Run button on command blocks.
 */
export function DesktopChatHost({ canRunCommands = false, children }: { canRunCommands?: boolean; children: ReactNode }) {
  const { openFile } = useFileViewer();
  const run = useTerminalController()?.run;
  const runCommand = canRunCommands ? run : undefined;
  // Pull request chips show the state and title the host knows; a new list redraws them.
  const lists = useChatPullRequestLists();
  const pullRequestLink = useMemo(() => pullRequestLinkLookup(lists), [lists]);
  const value = useMemo<ChatHostApi>(
    () => ({ openFile, runCommand, renderMermaid, renderCard: renderChatCard, pullRequestLink, modelLabel, readAttachmentPreview, ReadAloudButton, ReadAloudHighlight, ErrorAction }),
    [openFile, runCommand, pullRequestLink],
  );
  return <ChatHostProvider value={value}>{children}</ChatHostProvider>;
}
