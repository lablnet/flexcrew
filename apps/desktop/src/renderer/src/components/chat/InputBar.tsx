import { useState, useRef, useEffect, useMemo, type KeyboardEvent } from 'react';
import { 
  Send, 
  Square, 
  Hand, 
  ChevronDown, 
  Flame,
  Check,
  Folder,
} from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { MessageAttachment } from '../../../../shared/types.js';
import type { SlashCommandInfo } from '../../../../shared/types.js';
import { SlashCommandMenu } from './SlashCommandMenu.js';
import { useChatInput } from '@flexcrew/client/hooks/useChatInput.js';
import { useDesktopAttachments } from '../../hooks/useDesktopAttachments.js';
import { AttachmentStrip } from './attachments/AttachmentStrip.js';
import { AddAttachmentMenu } from './attachments/AddAttachmentMenu.js';
import { VoiceInputButton } from './attachments/VoiceInputButton.js';
import type { WorkspaceTab } from '../../lib/workspacePicker.js';

const PLACEHOLDER = {
  chat: 'Send a message to FlexCrew...',
  code: 'Ask to code, debug, test, or refactor…  Type / for commands',
  cowork: 'Write a message...',
  design: 'Describe your design or attach a reference image…',
};

function workspaceFolderLabel(path: string | undefined, extraCount = 0): string {
  if (!path) return 'Choose workspace';
  const parts = path.split(/[/\\]/).filter(Boolean);
  const name = parts[parts.length - 1] ?? path;
  if (extraCount > 0) return `${name} +${extraCount}`;
  return name;
}

interface InputBarProps {
  agentMode?: AgentMode;
  activeTab: 'chat' | 'cowork' | 'code' | 'design' | 'datahub';
  sessionName: string;
  codeWorkspaceFolder?: string;
  coworkWorkspaceFolder?: string;
  designWorkspaceFolder?: string;
  coworkConnectedDirs?: string[];
  processing: boolean;
  commands: SlashCommandInfo[];
  onSend: (text: string, attachments?: MessageAttachment[]) => void;
  onInterrupt: () => void;
  onPickWorkspace?: (tab: WorkspaceTab) => void;
  pickingWorkspace?: boolean;
}

export function InputBar({ 
  agentMode, 
  activeTab,
  sessionName,
  codeWorkspaceFolder,
  coworkWorkspaceFolder,
  coworkConnectedDirs = [],
  processing, 
  commands, 
  onSend, 
  onInterrupt,
  onPickWorkspace,
  pickingWorkspace = false,
  designWorkspaceFolder,
}: InputBarProps) {
  void agentMode;

  const workspaceTab = useMemo((): WorkspaceTab | null => {
    if (activeTab === 'code' || activeTab === 'cowork' || activeTab === 'design') return activeTab;
    return null;
  }, [activeTab]);

  const pickWorkspaceFolder = () => {
    if (!workspaceTab || pickingWorkspace) return;
    onPickWorkspace?.(workspaceTab);
  };

  const [selectedIndex, setSelectedIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [showAskMenu, setShowAskMenu] = useState(false);
  const [askMode, setAskMode] = useState<'ask' | 'act'>('ask');

  const attachmentAdapter = useDesktopAttachments(sessionName, {
    allowDirectory: activeTab === 'code',
  });

  const {
    text,
    setText,
    showAddMenu,
    setShowAddMenu,
    pendingAttachments,
    removeAttachment,
    pickFiles,
    pickDirectory,
    onPaste,
    onKeyDown: baseKeyDown,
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

  const showCommandMenu = text.startsWith('/') && !/\s/.test(text.slice(1));
  const commandQuery = showCommandMenu ? text.slice(1) : '';

  const filteredCommands = useMemo(() => {
    if (!showCommandMenu) return [];
    const q = commandQuery.toLowerCase();
    return commands.filter((cmd) => {
      if (!q) return true;
      if (cmd.name.startsWith(q)) return true;
      if (cmd.aliases.some((a) => a.startsWith(q))) return true;
      if (cmd.help.toLowerCase().includes(q)) return true;
      return false;
    });
  }, [commands, showCommandMenu, commandQuery]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [commandQuery]);

  useEffect(() => {
    if (!processing) textareaRef.current?.focus();
  }, [processing]);

  const applyCommand = (cmd: SlashCommandInfo) => {
    setText(`/${cmd.name} `);
    setSelectedIndex(0);
    textareaRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (showCommandMenu && filteredCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => (i + 1) % filteredCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => (i - 1 + filteredCommands.length) % filteredCommands.length);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        const cmd = filteredCommands[selectedIndex] ?? filteredCommands[0];
        if (cmd) applyCommand(cmd);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setText('');
        return;
      }
    }
    baseKeyDown(e);
  };

  const onInput = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  return (
    <div className="shrink-0 border-t border-white/[0.06] bg-[#12121a]/80 px-6 py-4 backdrop-blur-sm">
      <div
        className={cn(
          'relative mx-auto flex max-w-3xl flex-col rounded-2xl border border-white/[0.08] bg-[#1a1a24] p-3.5',
          'shadow-xl shadow-black/20 ring-1 ring-white/[0.04]',
          'transition-shadow focus-within:border-[#6366f1]/40 focus-within:ring-[#6366f1]/20'
        )}
      >
        {showCommandMenu && (
          <SlashCommandMenu
            commands={commands}
            query={commandQuery}
            selectedIndex={selectedIndex}
            onSelect={applyCommand}
            onHover={setSelectedIndex}
          />
        )}

        <AttachmentStrip attachments={pendingAttachments} onRemove={removeAttachment} />

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={(e) => void onPaste(e)}
          onInput={onInput}
          placeholder={PLACEHOLDER[activeTab]}
          rows={1}
          disabled={processing}
          className="max-h-40 min-h-[24px] w-full resize-none bg-transparent text-sm leading-relaxed text-white placeholder:text-[#8b8b9a]/60 focus:outline-none disabled:opacity-50 mb-3"
        />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            {activeTab === 'cowork' ? (
              <>
                <AddAttachmentMenu
                  open={showAddMenu}
                  onOpenChange={setShowAddMenu}
                  onAddFiles={() => void pickFiles()}
                  onSetWorkspace={pickWorkspaceFolder}
                  showSetWorkspace
                  setWorkspaceLabel="Add workspace folders"
                />
                <button
                  type="button"
                  onClick={pickWorkspaceFolder}
                  disabled={pickingWorkspace}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] text-[11px] font-semibold text-[#8b8b9a] hover:text-white cursor-pointer transition max-w-[160px] disabled:opacity-50"
                  title={coworkWorkspaceFolder ?? 'Select cowork workspace'}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">
                    {pickingWorkspace ? 'Opening…' : workspaceFolderLabel(coworkWorkspaceFolder, coworkConnectedDirs.length)}
                  </span>
                </button>

                <div className="relative">
                  <button 
                    type="button"
                    onClick={() => setShowAskMenu(!showAskMenu)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] text-[11px] font-semibold text-[#8b8b9a] hover:text-white cursor-pointer transition"
                  >
                    <Hand className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>{askMode === 'ask' ? 'Ask' : 'Act'}</span>
                    <ChevronDown className="h-3 w-3" />
                  </button>

                  {showAskMenu && (
                    <div className="absolute bottom-10 left-0 bg-[#25252d] border border-white/[0.08] rounded-xl shadow-xl p-1.5 w-64 z-30 flex flex-col">
                      <button 
                        type="button"
                        onClick={() => { setAskMode('ask'); setShowAskMenu(false); }}
                        className="flex items-start gap-2.5 text-left px-3 py-2.5 hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
                      >
                        <Hand className="h-4 w-4 text-white shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-white">Ask before acting</span>
                            {askMode === 'ask' && <Check className="h-3.5 w-3.5 text-[#3b82f6]" />}
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-0.5 m-0">Claude pauses so you can approve each action.</p>
                        </div>
                      </button>

                      <button 
                        type="button"
                        onClick={() => { setAskMode('act'); setShowAskMenu(false); }}
                        className="flex items-start gap-2.5 text-left px-3 py-2.5 hover:bg-white/[0.04] rounded-lg transition bg-transparent border-0 cursor-pointer"
                      >
                        <Flame className="h-4 w-4 text-white shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-white">Act without asking</span>
                            {askMode === 'act' && <Check className="h-3.5 w-3.5 text-[#3b82f6]" />}
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-0.5 m-0">Claude works without pausing for approval.</p>
                        </div>
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : activeTab === 'code' ? (
              <>
                <AddAttachmentMenu
                  open={showAddMenu}
                  onOpenChange={setShowAddMenu}
                  onAddFiles={() => void pickFiles()}
                  onSetWorkspace={pickWorkspaceFolder}
                  onAddDirectory={() => void pickDirectory()}
                  showSetWorkspace
                  showDirectory
                />
                <button
                  type="button"
                  onClick={pickWorkspaceFolder}
                  disabled={pickingWorkspace}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] text-[11px] font-semibold text-[#8b8b9a] hover:text-white cursor-pointer transition max-w-[160px] disabled:opacity-50"
                  title={codeWorkspaceFolder ?? 'Select code workspace'}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">
                    {pickingWorkspace ? 'Opening…' : workspaceFolderLabel(codeWorkspaceFolder)}
                  </span>
                </button>
              </>
            ) : activeTab === 'design' ? (
              <>
                <AddAttachmentMenu
                  open={showAddMenu}
                  onOpenChange={setShowAddMenu}
                  onAddFiles={() => void pickFiles()}
                  onSetWorkspace={pickWorkspaceFolder}
                  showSetWorkspace
                  setWorkspaceLabel="Choose design folder"
                />
                <button
                  type="button"
                  onClick={pickWorkspaceFolder}
                  disabled={pickingWorkspace}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition max-w-[160px] disabled:opacity-50',
                    designWorkspaceFolder
                      ? 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.04] text-[#8b8b9a] hover:text-white'
                      : 'bg-[#6366f1]/15 border-[#6366f1]/30 text-[#a5b4fc] hover:bg-[#6366f1]/25',
                  )}
                  title={designWorkspaceFolder ?? 'Select design project folder'}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {pickingWorkspace ? 'Opening…' : workspaceFolderLabel(designWorkspaceFolder)}
                  </span>
                </button>
              </>
            ) : (
              <AddAttachmentMenu
                open={showAddMenu}
                onOpenChange={setShowAddMenu}
                onAddFiles={() => void pickFiles()}
              />
            )}
          </div>

          <div className="flex items-center gap-2">
            <button 
              type="button"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] text-[11px] font-semibold border-0 text-[#8b8b9a] hover:text-white cursor-pointer transition"
            >
              <span>Sonnet 4.6</span>
              <ChevronDown className="h-3 w-3" />
            </button>
            
            <VoiceInputButton
              listening={listening}
              supported={voiceSupported}
              onToggle={toggleVoice}
            />

            {processing ? (
              <button
                type="button"
                onClick={onInterrupt}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-500/20 text-red-400 transition hover:bg-red-500/30 border-0 cursor-pointer"
                title="Stop"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={submit}
                disabled={!canSubmit}
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition active:scale-95 border-0 cursor-pointer',
                  canSubmit
                    ? 'bg-[#6366f1] text-white hover:bg-[#818cf8]'
                    : 'bg-white/[0.06] text-[#8b8b9a]'
                )}
                title="Send"
              >
                <Send className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {activeTab === 'cowork' ? (
        <p className="mx-auto mt-2.5 max-w-3xl text-center text-[10px] text-[#8b8b9a]/50 m-0">
          <span className="font-mono text-[#8b8b9a]/70">+</span> for files & folders · Folder pill shows workspace
        </p>
      ) : activeTab === 'code' ? (
        <p className="mx-auto mt-2.5 max-w-3xl text-center text-[10px] text-[#8b8b9a]/50 m-0">
          <span className="font-mono text-[#8b8b9a]/70">+</span> menu for files & workspace · Folder pill shows active project
        </p>
      ) : (
        <p className="mx-auto mt-2.5 max-w-3xl text-center text-[10px] text-[#8b8b9a]/50 m-0">
          Type <span className="font-mono text-[#8b8b9a]/70">/</span> for commands · Paste or ⌘U to attach · Shift+Enter for new line
        </p>
      )}
    </div>
  );
}