import { formatTokenUsage } from '../lib/tokenUsage.js';
import { UserMessageText } from './UserMessageText.js';
import type { ChatMessage } from '@flexcrew/client/types/chat.js';
import { MessageActions } from './MessageActions.js';
import { useContext, useEffect, useRef } from 'react';
import { MessageBranchingContext } from '../contexts/MessageBranchingContext.js';
import { useUserMessageControls } from '../hooks/useUserMessageControls.js';
import { useChatHost } from '../contexts/ChatHostContext.js';
import { VersionSwitcher } from './VersionSwitcher.js';
import { UserMessageEditor } from './UserMessageEditor.js';
import { cn } from '@lablnet/ui';
import { Bot, User, Wrench, Sparkles } from 'lucide-react';
import { MarkdownContent } from './MarkdownContent.js';
import { MessageAttachments } from './MessageAttachments.js';
import { DiffBlock } from './DiffBlock.js';
import { parseFileChange } from '@flexcrew/client/utils/formatFileChange.js';
import { isFileChangeResult } from '@flexcrew/core/utils/toolResult.js';
import { parseSupervisorDelegation } from '../utils/supervisorMessage.js';

interface MessageBubbleProps {
  message: ChatMessage;
  /** Re-ask the previous prompt (only passed for the latest assistant reply). */
  onRetry?: () => void;
  /** Go back to just after this reply: opens your next message for editing (a reply that ends the chat has none). */
  onRewind?: () => void;
  /** The id of your first message after this reply, for the host's reply actions (a fork stops before it). */
  nextUserMessageId?: string;
  /** Open this message of yours for editing now (asked for by Rewind on the reply before it). */
  editRequested?: boolean;
  onEditRequestHandled?: () => void;
  streaming?: boolean;
  compact?: boolean;
}

function roleLabel(message: ChatMessage): string {
  if (message.role === 'user') return 'You';
  if (message.role === 'activity') return 'FlexCrew';
  if (message.role === 'tool') return 'Change';
  if (message.role === 'system') return 'System';
  return 'FlexCrew';
}

function RoleIcon({ message }: { message: ChatMessage }) {
  if (message.role === 'user') return <User className="h-4 w-4" />;
  if (message.role === 'activity') return <Wrench className="h-4 w-4" />;
  if (message.role === 'tool') return <Sparkles className="h-4 w-4" />;
  if (message.role === 'system') return <Sparkles className="h-4 w-4 text-brand-lighter" />;
  return <Bot className="h-4 w-4" />;
}

export function MessageBubble({ message, streaming, compact = false, onRetry, onRewind, nextUserMessageId, editRequested, onEditRequestHandled }: MessageBubbleProps) {
  const isUser = message.role === 'user';
  const isActivity = message.role === 'activity';
  const supervisor = !isUser && !isActivity ? parseSupervisorDelegation(message.content) : null;
  const displayContent = supervisor ? supervisor.body : message.content;
  // Editing and version switching are offered in the main transcript only (not compact side chats).
  const branching = useContext(MessageBranchingContext);
  const controls = useUserMessageControls(message, compact ? null : branching);
  // Assistant replies light up the sentence being read aloud; the ref is only attached to their body.
  const readAloudBodyRef = useRef<HTMLDivElement>(null);
  const { modelLabel, ReadAloudHighlight, ReplyAction } = useChatHost();
  const bubbleRef = useRef<HTMLDivElement>(null);
  // Rewind on the reply before this message opens it for editing, in view.
  const { canEdit, startEdit } = controls;
  useEffect(() => {
    if (!editRequested) return;
    if (canEdit) {
      startEdit();
      bubbleRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    onEditRequestHandled?.();
  }, [editRequested, canEdit, startEdit, onEditRequestHandled]);

  const body = (() => {
    if (message.kind === 'diff' || (message.role === 'tool' && isFileChangeResult(message.content))) {
      const parsed = parseFileChange(message.content);
      return (
        <DiffBlock
          filePath={message.meta || parsed.filePath}
          action={parsed.action}
          diffBody={parsed.diffBody}
          machine={parsed.machine}
        />
      );
    }

    if (isUser) {
      return (
        <>
          {message.content && message.content !== '(attachments only)' && (
            <UserMessageText text={message.content} />
          )}
          {message.attachments?.length ? (
            <MessageAttachments attachments={message.attachments} />
          ) : null}
        </>
      );
    }

    if (isActivity) {
      return (
        <p className="text-sm text-white/70">
          <span className="font-medium text-brand-lighter">◆ </span>
          {message.content}
        </p>
      );
    }

    return (
      <>
        <div ref={message.role === 'assistant' ? readAloudBodyRef : undefined}>
          <MarkdownContent content={displayContent} />
          {message.role === 'assistant' && ReadAloudHighlight && <ReadAloudHighlight targetRef={readAloudBodyRef} text={displayContent} />}
        </div>
        {message.attachments?.length ? (
          <MessageAttachments attachments={message.attachments} />
        ) : null}
      </>
    );
  })();

  const bubble = (
    <div
      ref={bubbleRef}
      className={cn(
        'group/message relative flex gap-3',
        compact ? 'rounded-xl px-2 py-2' : 'py-2.5',
        // User turns are a soft right-aligned bubble; assistant turns read as plain text.
        isUser && compact && 'ml-auto w-fit max-w-[90%] bg-white/[0.08] px-3',
        isUser && !compact && 'ml-auto w-fit max-w-[85%] rounded-2xl bg-white/[0.07] px-4',
        !isUser && !compact && message.role === 'system' && 'rounded-xl bg-brand/5 px-3 ring-1 ring-brand/15',
        streaming && 'animate-pulse-subtle'
      )}
    >
      {!compact && (isActivity || message.role === 'system' || message.role === 'tool') && <div
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
          isUser
            ? 'bg-brand/25 text-brand-lighter'
            : isActivity
              ? 'bg-white/[0.04] text-subtle'
              : message.role === 'system'
                ? 'bg-brand/15 text-brand-lighter'
                : 'bg-white/[0.06] text-white/70'
        )}
      >
        <RoleIcon message={message} />
      </div>}
      <div className="min-w-0 flex-1 pt-0.5">
        <p className={isUser ? 'sr-only' : 'mb-1 text-xs font-medium text-subtle-dim'}>
          {roleLabel(message)}
          {message.role === 'assistant' && message.model && (
            <span aria-label="Reply model" className="ml-2 font-normal text-subtle-dim" title={message.model}>
              · {modelLabel ? modelLabel(message.model) : message.model.slice(message.model.indexOf(':') + 1)}
            </span>
          )}
          {message.role === 'assistant' && formatTokenUsage(message.usage) && (
            <span aria-label="Tokens used" className="ml-2 font-normal text-subtle-dim">· {formatTokenUsage(message.usage)}</span>
          )}
          {supervisor && (
            <span className="ml-2 inline-flex items-center rounded-md bg-brand/15 px-1.5 py-0.5 text-[10px] font-medium text-brand-lighter ring-1 ring-brand/25">
              Supervisor → {supervisor.role}
            </span>
          )}
          {streaming && <span className="ml-2 text-brand-light">typing…</span>}
        </p>
        {body}
        {/* Compact transcripts (side and beside chats) show a toolbar only on a reply, and only when the host adds its own button. */}
        {(!compact || (!isUser && message.role === 'assistant' && ReplyAction)) && !streaming && (isUser || message.role === 'assistant') && displayContent.trim() && !(isUser && controls.showVersions) && (
          <MessageActions
            text={displayContent}
            align={isUser ? 'right' : 'left'}
            onEdit={isUser && controls.canEdit ? controls.startEdit : undefined}
            onRetry={onRetry}
            onRewind={onRewind}
            nextUserMessageId={nextUserMessageId}
            readAloud={message.role === 'assistant'}
          />
        )}
      </div>
    </div>
  );

  // Messages being edited, or that have edited versions, get a column: bubble (or editor) above, controls below.
  if (isUser && !compact && (controls.editing || controls.showVersions)) {
    return (
      <div className="group/message flex flex-col items-end gap-1 py-0.5">
        {controls.editing ? (
          <UserMessageEditor
            draft={controls.draft}
            onDraftChange={controls.setDraft}
            canSend={controls.canSend}
            sending={controls.sending}
            error={controls.error}
            onSend={() => void controls.submitEdit()}
            onCancel={controls.cancelEdit}
          />
        ) : bubble}
        {!controls.editing && message.branch && (
          <div className="flex items-center gap-1 pr-1">
            <VersionSwitcher branch={message.branch} disabled={controls.versionsDisabled} onSwitch={(index) => void controls.switchTo(index)} />
            <MessageActions floating={false} text={displayContent} onEdit={controls.canEdit ? controls.startEdit : undefined} />
          </div>
        )}
        {!controls.editing && controls.error && <p role="alert" className="m-0 pr-1 text-xs text-red-400">{controls.error}</p>}
      </div>
    );
  }

  return bubble;
}
