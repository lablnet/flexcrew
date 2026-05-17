import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Briefcase,
  Hammer,
  Loader2,
  Plus,
  Folder,
  Hand,
  Zap,
  Flame,
  Sun,
  ChevronDown,
  Check,
  Database,
} from 'lucide-react';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { ChatMessage, MessageAttachment } from '../../../../shared/types.js';
import { useChatInput } from '@flexcrew/client/hooks/useChatInput.js';
import { useDesktopAttachments } from '../../hooks/useDesktopAttachments.js';
import { AttachmentStrip } from './attachments/AttachmentStrip.js';
import { AddAttachmentMenu } from './attachments/AddAttachmentMenu.js';
import { VoiceInputButton } from './attachments/VoiceInputButton.js';
import { MessageBubble } from './MessageBubble.js';
import { ToolOutputBlock } from './ToolOutputBlock.js';
import { groupToolMessages, isToolOutputItem } from '../../utils/groupToolMessages.js';
import { FinanceProposalCard } from '../finance/FinanceProposalCard.js';
import type { FinanceProposal } from '@flexcrew/core/types/finance.js';
import { cn } from '@lablnet/ui';
import { CoworkFolderList } from '../cowork/CoworkFolderList.js';

interface ChatViewProps {
  agentMode?: AgentMode;
  activeTab: 'chat' | 'cowork' | 'code' | 'design' | 'datahub';
  sessionName: string;
  coworkWorkspaceFolder?: string;
  coworkConnectedDirs?: string[];
  codeWorkspaceFolder?: string;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
  onSend: (text: string, attachments?: MessageAttachment[]) => void;
  onInterrupt?: () => void;
  onPickCoworkFolder?: () => void;
  onRemoveCoworkFolder?: (path: string) => void;
  onSetCoworkPrimaryFolder?: (path: string) => void;
  onCreateCoworkProject?: () => void;
  onApplyFinanceProposal?: (proposal: FinanceProposal) => void;
  financeCurrency?: string;
}

const FlexCrewLogo = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="text-brand shrink-0">
    <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    <path d="M2 17L12 22L22 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M2 12L12 17L22 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function folderLabel(path: string | undefined, extraCount = 0): string {
  if (!path) return 'Choose a folder';
  const parts = path.split(/[/\\]/).filter(Boolean);
  const name = parts[parts.length - 1] ?? path;
  if (extraCount > 0) return `${name} +${extraCount}`;
  return name;
}

function tryParseFinanceProposal(content: string): FinanceProposal | null {
  if (!content || !content.includes('requiresApproval')) return null;
  try {
    const data = JSON.parse(content);
    if (data?.requiresApproval && data?.proposal) {
      return data.proposal as FinanceProposal;
    }
  } catch {}
  return null;
}

export function ChatView({
  agentMode,
  activeTab,
  sessionName,
  coworkWorkspaceFolder,
  coworkConnectedDirs = [],
  codeWorkspaceFolder,
  messages,
  streamText,
  processing,
  status,
  error,
  onSend,
  onPickCoworkFolder,
  onRemoveCoworkFolder,
  onSetCoworkPrimaryFolder,
  onCreateCoworkProject,
  onApplyFinanceProposal,
  financeCurrency,
}: ChatViewProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  void agentMode;
  void codeWorkspaceFolder;

  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [showAskMenu, setShowAskMenu] = useState(false);
  const [askMode, setAskMode] = useState<'ask' | 'act'>('ask');
  const [proposalStatuses, setProposalStatuses] = useState<Record<string, 'approved' | 'rejected'>>(() => {
    try {
      const stored = localStorage.getItem('flexcrew_finance_proposals');
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  });

  const attachmentAdapter = useDesktopAttachments(sessionName, {
    allowDirectory: activeTab === 'code',
  });

  const {
    text: inputText,
    setText: setInputText,
    showAddMenu,
    setShowAddMenu,
    pendingAttachments,
    removeAttachment,
    pickFiles,
    onPaste,
    onKeyDown,
    submit,
    listening,
    voiceSupported,
    toggleVoice,
    canSubmit,
  } = useChatInput({
    attachmentAdapter,
    allowDirectory: activeTab === 'code',
    onSend,
    processing,
  });

  const displayItems = useMemo(
    () => groupToolMessages(messages, { processing }),
    [messages, processing],
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamText, processing]);

  const showEmpty = messages.length === 0 && !processing && !streamText;

  const inputShellClass = cn(
    'relative flex flex-col rounded-2xl border border-white/[0.08] bg-surface-elevated p-3.5',
    'shadow-xl shadow-black/20 ring-1 ring-white/[0.04]',
  );

  return (
    <div className="flex-1 overflow-y-auto text-white flex flex-col relative min-h-0 bg-background">
      {showEmpty && (
        <div className="absolute top-4 right-6 z-10">
          <button className="text-xs bg-transparent border-0 text-subtle hover:text-white cursor-pointer transition font-medium">
            What's new
          </button>
        </div>
      )}

      {showEmpty ? (
        <div className="flex-1 flex flex-col items-center justify-center max-w-3xl mx-auto w-full px-6 py-12">
          {activeTab === 'cowork' ? (
            /* Redesigned Cowork Startup Layout */
            <div className="w-full flex flex-col items-stretch">

              <div className="flex flex-col items-center text-center mb-8">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-brand/20 to-violet-600/20 ring-1 ring-white/[0.08]">
                  <FlexCrewLogo />
                </div>
                <p className="mb-1 text-2xs font-medium uppercase tracking-wider text-brand-light m-0">
                  Cowork mode
                </p>
                <h1 className="text-lg font-semibold text-white m-0">
                  Let's knock something off your list
                </h1>
                <p className="mt-2 max-w-md text-sm text-subtle m-0">
                  Learn how to use Cowork safely.
                </p>
              </div>

              <div className={cn(inputShellClass, 'mb-6')}>
                <AttachmentStrip attachments={pendingAttachments} onRemove={removeAttachment} />

                <textarea
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={onKeyDown}
                  onPaste={(e) => void onPaste(e)}
                  placeholder="How can I help you today?"
                  rows={2}
                  disabled={processing}
                  className="w-full resize-none bg-transparent border-0 text-sm text-white placeholder:text-subtle/60 focus:outline-none mb-3"
                />

                <div className="flex items-center justify-between mt-auto">
                  <AddAttachmentMenu
                    open={showAddMenu}
                    onOpenChange={setShowAddMenu}
                    onAddFiles={() => void pickFiles()}
                  />

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] text-micro font-semibold border-0 text-subtle hover:text-white cursor-pointer transition"
                    >
                      <span>Sonnet 4.6 Medium</span>
                      <ChevronDown className="h-3 w-3" />
                    </button>
                    <VoiceInputButton
                      listening={listening}
                      supported={voiceSupported}
                      onToggle={toggleVoice}
                    />
                    <button
                      type="button"
                      onClick={submit}
                      disabled={!canSubmit}
                      className={cn(
                        'px-3 py-1.5 rounded-xl text-xs font-semibold border-0 cursor-pointer transition',
                        canSubmit
                          ? 'bg-brand text-white hover:bg-brand-light'
                          : 'bg-white/[0.06] text-subtle',
                      )}
                    >
                      Send
                    </button>
                  </div>
                </div>

                {/* Separator line inside input container */}
                <div className="h-[1px] bg-white/[0.06] my-3" />

                {/* Sub-toolbar inside box */}
                <div className="flex items-center gap-2.5">

                  {/* Project Selector */}
                  <div className="relative">
                    <button
                      onClick={() => setShowProjectMenu(!showProjectMenu)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] text-micro font-semibold text-subtle hover:text-white border border-white/[0.04] cursor-pointer transition"
                    >
                      <Folder className="h-3.5 w-3.5 text-subtle" />
                      <span>{folderLabel(coworkWorkspaceFolder, coworkConnectedDirs.length)}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-subtle" />
                    </button>

                    {/* Popover Projects menu */}
                    {showProjectMenu && (
                      <div className="absolute top-10 left-0 bg-surface-menu border border-white/[0.08] rounded-xl shadow-xl p-2 w-72 z-30 flex flex-col max-h-80 overflow-y-auto">
                        <p className="text-2xs font-semibold uppercase tracking-wider text-subtle px-1 mb-2 m-0">
                          Workspace folders
                        </p>
                        {onPickCoworkFolder && onRemoveCoworkFolder && onSetCoworkPrimaryFolder ? (
                          <CoworkFolderList
                            primary={coworkWorkspaceFolder ?? null}
                            connectedDirs={coworkConnectedDirs}
                            compact
                            onAddFolders={() => {
                              setShowProjectMenu(false);
                              onPickCoworkFolder();
                            }}
                            onRemoveFolder={(p) => {
                              void onRemoveCoworkFolder?.(p);
                            }}
                            onSetPrimaryFolder={(p) => {
                              void onSetCoworkPrimaryFolder?.(p);
                            }}
                          />
                        ) : null}
                        <div className="h-[1px] bg-white/[0.06] my-2" />
                        <button
                          type="button"
                          onClick={() => {
                            setShowProjectMenu(false);
                            onCreateCoworkProject?.();
                          }}
                          className="flex items-center gap-2 text-left px-2 py-2 text-xs font-medium text-white hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5 text-subtle" />
                          <span>Create new project</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Ask Permission Selector */}
                  <div className="relative">
                    <button
                      onClick={() => setShowAskMenu(!showAskMenu)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] text-micro font-semibold text-subtle hover:text-white border border-white/[0.04] cursor-pointer transition"
                    >
                      <Hand className="h-3.5 w-3.5 text-subtle" />
                      <span>{askMode === 'ask' ? 'Ask' : 'Act'}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-subtle" />
                    </button>

                    {/* Popover Ask Menu */}
                    {showAskMenu && (
                      <div className="absolute top-10 left-0 bg-surface-menu border border-white/[0.08] rounded-xl shadow-xl p-1.5 w-64 z-30 flex flex-col">
                        <button
                          onClick={() => { setAskMode('ask'); setShowAskMenu(false); }}
                          className="flex items-start gap-2.5 text-left px-3 py-2.5 hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
                        >
                          <Hand className="h-4 w-4 text-white shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-white">Ask before acting</span>
                              {askMode === 'ask' && <Check className="h-3.5 w-3.5 text-blue-500" />}
                            </div>
                            <p className="text-2xs text-muted-foreground mt-0.5 m-0">Claude pauses so you can approve each action.</p>
                          </div>
                        </button>

                        <button
                          onClick={() => { setAskMode('act'); setShowAskMenu(false); }}
                          className="flex items-start gap-2.5 text-left px-3 py-2.5 hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
                        >
                          <Flame className="h-4 w-4 text-white shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-white">Act without asking</span>
                              {askMode === 'act' && <Check className="h-3.5 w-3.5 text-blue-500" />}
                            </div>
                            <p className="text-2xs text-muted-foreground mt-0.5 m-0">Claude works without pausing for approval.</p>
                          </div>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Usage notification */}
                  <div className="flex items-center gap-1.5 text-2xs text-subtle/70 ml-auto">
                    <Zap className="h-3 w-3 text-yellow-500 fill-current" />
                    <span>2× more usage until July 5</span>
                  </div>
                </div>
              </div>

              {/* Pick a task suggestions section */}
              <div className="text-left">
                <div className="flex items-center gap-1.5 text-2xs font-medium uppercase tracking-wider text-brand-light mb-3">
                  <Sun className="h-3.5 w-3.5" />
                  <span>Pick a task, any task</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setInputText('Optimize my week')}
                    className="flex items-center gap-3 rounded-xl bg-white/[0.02] hover:bg-white/[0.04] ring-1 ring-white/[0.08] p-3 text-left cursor-pointer transition active:scale-[0.98]"
                  >
                    <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-brand/20 to-violet-600/20 ring-1 ring-white/[0.08] flex items-center justify-center shrink-0">
                      <Sun className="h-4 w-4 text-brand-lighter" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-white m-0">Optimize my week</p>
                      <p className="text-2xs text-subtle m-0 mt-0.5">Template task</p>
                    </div>
                  </button>

                  <button
                    onClick={() => setInputText('Organize my screenshots')}
                    className="flex items-center gap-3 rounded-xl bg-white/[0.02] hover:bg-white/[0.04] ring-1 ring-white/[0.08] p-3 text-left cursor-pointer transition active:scale-[0.98]"
                  >
                    <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-brand/20 to-violet-600/20 ring-1 ring-white/[0.08] flex items-center justify-center shrink-0">
                      <Folder className="h-4 w-4 text-brand-lighter" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-white m-0">Organize my screenshots</p>
                      <p className="text-2xs text-subtle m-0 mt-0.5">Template task</p>
                    </div>
                  </button>
                </div>
              </div>

            </div>
          ) : activeTab === 'design' ? (
            <div className="flex flex-col items-center text-center px-4">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand/30 to-violet-600/20 ring-1 ring-white/[0.08]">
                <Briefcase className="h-6 w-6 text-brand-lighter" />
              </div>
              <p className="mb-1 text-2xs font-medium uppercase tracking-wider text-brand-light">Design mode</p>
              <h2 className="text-base font-semibold text-white">Describe your design</h2>
              <p className="mt-2 text-xs text-subtle leading-relaxed">
                Attach screenshots or reference images, then ask for a landing page, dashboard, mobile app, or any UI.
              </p>
              {error && (
                <div className="mt-4 w-full rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 text-left">
                  {error}
                </div>
              )}
            </div>
          ) : activeTab === 'datahub' ? (
            <div className="flex flex-col items-center text-center px-4">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500/20 to-indigo-600/20 ring-1 ring-white/[0.08]">
                <Database className="h-7 w-7 text-indigo-400" />
              </div>
              <p className="mb-1 text-2xs font-medium uppercase tracking-wider text-indigo-400">
                DataHub · Web research & extraction
              </p>
              <h2 className="text-lg font-semibold text-white">
                What data do you want to extract?
              </h2>
              <p className="mt-2 max-w-md text-sm text-subtle">
                Give me a URL and describe what fields you need. I'll discover the site structure, build a reusable extraction template, and extract structured datasets.
              </p>

              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-lg text-left">
                <button
                  type="button"
                  onClick={() => onSend('Extract companies with name, website, and description from https://lablnet.com')}
                  className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 hover:bg-white/[0.05] transition cursor-pointer text-xs"
                >
                  <p className="font-medium text-white mb-0.5">⚡ Web Extraction</p>
                  <p className="text-micro text-subtle m-0">"Extract companies with name, url from..."</p>
                </button>
                <button
                  type="button"
                  onClick={() => onSend('List all saved datasets and their latest row counts')}
                  className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 hover:bg-white/[0.05] transition cursor-pointer text-xs"
                >
                  <p className="font-medium text-white mb-0.5">📊 List Datasets</p>
                  <p className="text-micro text-subtle m-0">"List all saved datasets and runs"</p>
                </button>
              </div>

              {error && (
                <div className="mt-4 w-full rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 text-left">
                  {error}
                </div>
              )}
            </div>
          ) : (
            /* Original Empty view (Chat / Code modes) */
            <>
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-brand/20 to-violet-600/20 ring-1 ring-white/[0.08]">
                {activeTab === 'code' ? <Hammer className="h-7 w-7 text-brand-lighter" /> : <Briefcase className="h-7 w-7 text-brand-lighter" />}
              </div>
              <p className="mb-1 text-2xs font-medium uppercase tracking-wider text-brand-light">
                {activeTab === 'code' ? 'Code mode' : 'Chat mode'}
              </p>
              <h2 className="text-lg font-semibold text-white">
                {activeTab === 'code' ? 'What can I help you build?' : 'What can I help you with?'}
              </h2>
              <p className="mt-2 max-w-md text-sm text-subtle">
                {activeTab === 'code'
                  ? 'Ask me to write code, debug issues, run tests, or refactor your project.'
                  : 'Ask questions, explore ideas, or read files — no writes or shell commands.'}
              </p>
            </>
          )}
        </div>
      ) : (
        /* Message History Render */
        <div className="flex-1 flex flex-col">
          <div className="mx-auto w-full max-w-3xl flex-1 px-4">
            {displayItems.map((item) => {
              if (isToolOutputItem(item)) {
                const proposal = tryParseFinanceProposal(item.content);
                if (proposal) {
                  return (
                    <FinanceProposalCard
                      key={item.id}
                      proposal={proposal}
                      currency={financeCurrency}
                      disabled={processing}
                      statusOverride={proposalStatuses[proposal.id]}
                      onApprove={(p) => {
                        setProposalStatuses((prev) => {
                          const next = { ...prev, [p.id]: 'approved' as const };
                          try { localStorage.setItem('flexcrew_finance_proposals', JSON.stringify(next)); } catch {}
                          return next;
                        });
                        onApplyFinanceProposal?.(p);
                      }}
                      onReject={(p) => {
                        setProposalStatuses((prev) => {
                          const next = { ...prev, [p.id]: 'rejected' as const };
                          try { localStorage.setItem('flexcrew_finance_proposals', JSON.stringify(next)); } catch {}
                          return next;
                        });
                      }}
                    />
                  );
                }
                return (
                  <ToolOutputBlock
                    key={item.id}
                    label={item.label}
                    content={item.content}
                    pending={item.pending}
                    attachments={item.attachments}
                  />
                );
              }
              return <MessageBubble key={item.id} message={item} />;
            })}

            {streamText && (
              <MessageBubble
                streaming
                message={{
                  id: 'streaming',
                  role: 'assistant',
                  content: streamText,
                  kind: 'markdown',
                  timestamp: new Date().toISOString(),
                }}
              />
            )}

            {processing && !streamText && (
              <div className="flex items-center gap-2 px-2 py-3 text-xs text-subtle">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-light" />
                <span>{status || 'Working...'}</span>
              </div>
            )}

            {error && (
              <div className="my-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 text-left">
                {error}
              </div>
            )}
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}