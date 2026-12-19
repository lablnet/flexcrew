import { useMemo, type ReactNode, type RefObject } from 'react';
import { Loader2, Square, Volume2, VolumeX } from 'lucide-react';
import { localAgentCatalog } from '@flexcrew/core/services/settings/types.js';
import { ChatHostProvider, messageActionButtonClass, type ChatHostApi } from '@flexcrew/ui';
import { useFileViewer } from '../../contexts/FileViewerContext.js';
import { useTerminalController } from '../../contexts/TerminalContext.js';
import { useReadAloud } from '../../hooks/useReadAloud.js';
import { useReadAloudHighlight } from '../../hooks/useReadAloudHighlight.js';
import { InlineMermaidBlock } from '../diagram/InlineMermaidBlock.js';
import { renderChatCard } from '../cards/renderChatCard.js';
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
    () => ({ openFile, runCommand, renderMermaid, renderCard: renderChatCard, pullRequestLink, modelLabel, readAttachmentPreview, ReadAloudButton, ReadAloudHighlight }),
    [openFile, runCommand, pullRequestLink],
  );
  return <ChatHostProvider value={value}>{children}</ChatHostProvider>;
}
