import { useEffect, useMemo, useRef } from 'react';
import { ArrowUp, GitFork, Paperclip, Plus, Send, Square, X } from 'lucide-react';
import type { useSideChat } from '../../hooks/useSideChat.js';
import { ChatHostProvider, ChatTranscript, useChatHost } from '@flexcrew/ui';
import { InlinePrompts } from '../chat/InlinePrompts.js';
import { useSideChatComposer } from '../../hooks/useSideChatComposer.js';
import { VoiceInputButton } from '../chat/attachments/VoiceInputButton.js';
import { DictationStatusStrip } from '../chat/attachments/DictationStatusStrip.js';
import { SideChatReplyActions } from './SideChatReplyActions.js';
import { InSideChatContext } from '../../contexts/InSideChatContext.js';
import { AttachmentStrip } from '../chat/attachments/AttachmentStrip.js';
import { SIDE_CHAT_WIDTH_CSS } from '../../lib/layout/sidePanels.js';

interface SideChatPanelProps {
  chat: ReturnType<typeof useSideChat>;
  mode: string;
  model: string;
  mainBusy: boolean;
  /** The conversation this side chat branches from: attached files are staged for it. */
  sessionName: string;
  /** Whether that chat can take files handed over with a draft (Finance cannot). */
  mainTakesFiles: boolean;
  /** Drawn as a tab of the panel beside the chat, filling it, instead of a column of its own. */
  docked?: boolean;
  /** Closing the tab (docked). */
  onClose?: () => void;
}

const iconButton = 'grid size-8 shrink-0 place-items-center rounded-lg text-subtle transition hover:bg-white/[0.07] hover:text-white disabled:opacity-35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400';

export function SideChatPanel({ chat, mode, model, mainBusy, sessionName, mainTakesFiles, docked = false, onClose }: SideChatPanelProps) {
  const { text, setText, input, dictation, submit: submitComposer, sendToMain, canSendToMain, handOverError, pending, removeAttachment, hasAttachments, pickFiles, onPaste, attachError } = useSideChatComposer(chat, mainBusy, sessionName, mainTakesFiles);
  const scroller = useRef<HTMLDivElement>(null);
  // The app's own chat host (file links, cards) plus one more button under each reply.
  const host = useChatHost();
  const sideHost = useMemo(() => ({ ...host, ReplyAction: SideChatReplyActions }), [host]);
  const follow = useRef(true);

  useEffect(() => {
    follow.current = true;
  }, [chat.activeTabId, chat.open]);

  useEffect(() => {
    const view = scroller.current;
    if (chat.open && view && follow.current) view.scrollTop = view.scrollHeight;
  }, [chat.open, chat.messages, chat.stream]);

  function submit() {
    follow.current = true;
    void submitComposer();
  }

  function close() {
    if (docked) { onClose?.(); return; }
    chat.close();
    document.querySelector<HTMLButtonElement>('[aria-controls="side-chat-panel"]')?.focus();
  }

  return (
    <aside
      data-prompt-surface="side-chat"
      id="side-chat-panel"
      style={docked ? undefined : { width: SIDE_CHAT_WIDTH_CSS }}
      aria-labelledby="side-chat-title"
      className={docked
        ? 'flex h-full min-h-0 flex-col bg-surface-sidebar text-white'
        : `${chat.open ? 'flex' : 'hidden'} h-full min-h-0 shrink-0 flex-col border-l border-white/[0.06] bg-surface-sidebar text-white`}
      onKeyDown={event => {
        if (event.key === 'Escape' && !event.defaultPrevented) { event.stopPropagation(); close(); }
      }}
    >
      <header className="flex min-h-[58px] shrink-0 items-center gap-2.5 border-b border-white/[0.06] px-3.5">
        <div className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand-lighter">
          <GitFork size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="side-chat-title" className="m-0 text-sm font-semibold">Side Chat</h2>
          <p className="m-0 mt-0.5 truncate text-[11px] text-subtle">{mode} · Temporary</p>
        </div>
        <button type="button" aria-label="New side chat tab" title="New side chat tab" className={iconButton}
          onClick={chat.addTab}><Plus size={17} /></button>
        <button type="button" aria-label="Close side chat" title="Close side chat" className={iconButton}
          onClick={close}><X size={17} /></button>
      </header>

      {chat.tabs.length > 0 && (
        <div
          role="tablist"
          aria-label="Side chat tabs"
          className="flex shrink-0 items-center gap-1 border-b border-white/[0.06] bg-transparent px-2.5 py-1.5 overflow-x-auto"
        >
          {chat.tabs.map((tab) => {
            const isActive = tab.id === chat.activeTabId;
            return (
              <div
                key={tab.id}
                className={`group flex min-w-0 max-w-[130px] shrink-0 items-center rounded-lg border text-xs transition ${
                  isActive
                    ? 'border-white/[0.12] bg-white/[0.08] text-white font-medium shadow-xs'
                    : 'border-transparent text-subtle hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  title={tab.title}
                  onClick={() => chat.selectTab(tab.id)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 truncate border-0 bg-transparent py-1 pl-2 pr-1 text-left text-xs cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400"
                >
                  {tab.busy && (
                    <span className="size-1.5 shrink-0 rounded-full bg-indigo-400 animate-pulse" />
                  )}
                  <span className="truncate">{tab.title}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Close ${tab.title}`}
                  title="Close tab"
                  disabled={tab.busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    chat.closeTab(tab.id);
                  }}
                  className="mr-1 grid size-5 shrink-0 place-items-center rounded text-subtle opacity-60 hover:bg-white/10 hover:text-white hover:opacity-100 disabled:opacity-20 cursor-pointer"
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            aria-label="New tab"
            title="New tab"
            onClick={chat.addTab}
            className="grid size-6 shrink-0 place-items-center rounded text-subtle hover:bg-white/[0.07] hover:text-white disabled:opacity-35 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400"
          >
            <Plus size={13} />
          </button>
        </div>
      )}

      <div ref={scroller} role="log" aria-label="Side Chat messages" aria-live="off"
        className="min-h-0 flex-1 overflow-y-auto break-words py-3"
        onScroll={event => {
          const view = event.currentTarget;
          follow.current = view.scrollHeight - view.scrollTop - view.clientHeight < 64;
        }}>
        {!chat.messages.length && !chat.busy && !chat.error && (
          <div className="mx-auto flex min-h-full max-w-[280px] flex-col items-center justify-center px-6 py-8 text-center">
            <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-brand/10 text-brand-lighter">
              <GitFork size={22} strokeWidth={1.6} />
            </div>
            <h3 className="m-0 text-base font-semibold">Follow a thought</h3>
            <p className="mb-0 mt-2 text-sm leading-relaxed text-subtle">
              Ask a follow-up or try an idea using this conversation’s context and {mode} tools.
            </p>
          </div>
        )}
        <ChatHostProvider value={sideHost}>
          <InSideChatContext.Provider value={true}>
            <ChatTranscript model={model} messages={chat.messages} streamText={chat.stream} processing={chat.busy}
              status="Working…" error={chat.error} compact timerKey={`side-chat:${chat.id ?? 'none'}`}
              footer={<InlinePrompts surface="side-chat" compact />} />
          </InSideChatContext.Provider>
        </ChatHostProvider>
      </div>

      <form className="shrink-0 px-3.5 pb-3.5 pt-2" onSubmit={event => { event.preventDefault(); submit(); }}>
        <div className="rounded-2xl border border-white/[0.08] bg-surface-input p-2 shadow-sm focus-within:border-brand/50">
          <AttachmentStrip attachments={pending} onRemove={removeAttachment} className="px-1" />
          {attachError && <p role="alert" className="m-0 mb-1 px-2 text-[11px] text-amber-300">{attachError}</p>}
          {handOverError && <p role="alert" className="m-0 mb-1 px-2 text-[11px] text-amber-300">{handOverError}</p>}
          <DictationStatusStrip {...dictation.strip} compact className="mb-1" />
          <textarea
            ref={input}
            aria-label="Message Side Chat"
            rows={2}
            maxLength={20_000}
            placeholder="Ask a side question…"
            value={text}
            onChange={event => setText(event.target.value)}
            onPaste={onPaste}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
            className="block w-full resize-none bg-transparent px-2 py-1 text-sm leading-relaxed outline-none placeholder:text-subtle"
          />
          <div className="flex items-center justify-between gap-2 pl-2">
            <span className="text-[11px] text-subtle">{dictation.listening ? 'Listening…' : mainBusy ? 'Main chat is working…' : 'Separate from main history'}</span>
            <div className="flex items-center gap-1.5">
              <button type="button" aria-label="Attach files or images" title="Attach files or images" onClick={pickFiles} disabled={chat.busy || mainBusy} className={iconButton}>
                <Paperclip size={16} />
              </button>
              <VoiceInputButton {...dictation.button} />
              <button type="button" aria-label="Send draft to main chat" title="Send what you typed to the main chat instead. It starts on it, or waits until it is free."
                onClick={sendToMain} disabled={!canSendToMain} className={iconButton}>
                <Send size={15} />
              </button>
              {chat.busy ? (
                <button type="button" aria-label="Stop side chat reply" title="Stop reply" onClick={chat.stop}
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-brand-on hover:bg-brand-hover">
                  <Square size={11} fill="currentColor" />
                </button>
              ) : (
                <button type="submit" aria-label="Send side chat message" title="Send message" disabled={(!text.trim() && !hasAttachments) || mainBusy}
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-brand-on hover:bg-brand-hover disabled:bg-white/10 disabled:text-subtle">
                  <ArrowUp size={17} strokeWidth={2.5} />
                </button>
              )}
            </div>
          </div>
        </div>
      </form>
    </aside>
  );
}
