import { useSlashCommandMenu } from '../../hooks/useSlashCommandMenu.js';
import { useSkillMentionMenu } from '../../hooks/useSkillMentionMenu.js';
import { PermissionModeMenu } from './PermissionModeMenu.js';
import { workspaceFolderLabel } from './workspaceFolderLabel.js';
import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { ModelPicker } from '../settings/ModelPicker.js';
import { Send, Square, Folder } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { AgentMode, PermissionMode } from '@flexcrew/core/types/agent.js';
import type { MessageAttachment, SkillInfo, SlashCommandInfo } from '../../../../shared/types.js';
import { SlashCommandMenu } from './SlashCommandMenu.js';
import { SkillMentionMenu } from './SkillMentionMenu.js';
import { useChatInput } from '@flexcrew/client/hooks/useChatInput.js';
import { useDesktopAttachments } from '../../hooks/useDesktopAttachments.js';
import { AttachmentStrip } from './attachments/AttachmentStrip.js';
import { AddAttachmentMenu } from './attachments/AddAttachmentMenu.js';
import { VoiceInputButton } from './attachments/VoiceInputButton.js';
import type { WorkspaceTab } from '../../lib/workspacePicker.js';
import { useSideChatBusy } from '../sideChat/SideChatLauncher.js';

const PLACEHOLDER = {
  datahub: 'Ask about your web data workflows…',
  chat: 'Send a message to FlexCrew… Type @ for skills',
  code: 'Ask to code, debug, test, or refactor…  Type / for commands, @ for skills',
  cowork: 'Write a message… Type @ for skills',
  design: 'Describe your design or attach a reference image…',
  diagram: 'Describe a flowchart, sequence, ER, or architecture diagram…',
  datahub: 'Describe what data to extract…',
};

interface InputBarProps {
  agentMode?: AgentMode;
  activeTab: 'chat' | 'cowork' | 'code' | 'design' | 'diagram' | 'datahub';
  sessionName: string;
  codeWorkspaceFolder?: string;
  coworkWorkspaceFolder?: string;
  designWorkspaceFolder?: string;
  diagramWorkspaceFolder?: string;
  coworkConnectedDirs?: string[];
  processing: boolean;
  commands: SlashCommandInfo[];
  skills?: SkillInfo[];
  permissionMode?: PermissionMode;
  onSetPermissionMode?: (mode: PermissionMode) => void;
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
  skills = [],
  permissionMode,
  onSetPermissionMode,
  onSend,
  onInterrupt,
  onPickWorkspace,
  pickingWorkspace = false,
  designWorkspaceFolder,
  diagramWorkspaceFolder,
}: InputBarProps) {
  void agentMode;
  const sideBusy = useSideChatBusy();

  const workspaceTab = useMemo((): WorkspaceTab | null => {
    if (activeTab === 'code' || activeTab === 'cowork' || activeTab === 'design' || activeTab === 'diagram') return activeTab;
    return null;
  }, [activeTab]);

  const pickWorkspaceFolder = () => {
    if (!workspaceTab || pickingWorkspace) return;
    onPickWorkspace?.(workspaceTab);
  };

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [showAskMenu, setShowAskMenu] = useState(false);
  const askMode = permissionMode ?? 'ask';
  const handleSetAskMode = useCallback(
    (mode: PermissionMode) => {
      onSetPermissionMode?.(mode);
    },
    [onSetPermissionMode]
  );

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
    processing: processing || sideBusy,
  });

  useEffect(() => {
    if (!processing) textareaRef.current?.focus();
  }, [processing]);

  const {
    showCommandMenu,
    filteredCommands,
    selectedIndex: slashSelectedIndex,
    setSelectedIndex: setSlashSelectedIndex,
    applyCommand,
    onKeyDown: onSlashKeyDown,
  } = useSlashCommandMenu({
    text,
    setText,
    commands,
    focus: () => textareaRef.current?.focus(),
    baseKeyDown,
  });

  const {
    showSkillMenu,
    skillQuery,
    filteredSkills,
    selectedIndex: skillSelectedIndex,
    setSelectedIndex: setSkillSelectedIndex,
    applySkill,
    onKeyDown,
  } = useSkillMentionMenu({
    text,
    setText,
    skills,
    textareaRef,
    baseKeyDown: onSlashKeyDown,
  });

  const onInput = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  return (
    <div className="shrink-0 border-t border-white/[0.06] bg-surface-elevated/80 px-6 py-4 backdrop-blur-sm">
      <div
        className={cn(
          'relative mx-auto flex max-w-3xl flex-col rounded-2xl border border-white/[0.08] bg-surface-elevated p-3.5',
          'shadow-xl shadow-black/20 ring-1 ring-white/[0.04]',
          'transition-shadow focus-within:border-brand/40 focus-within:ring-brand/20'
        )}
      >
        {showCommandMenu && (
          <SlashCommandMenu
            commands={filteredCommands}
            selectedIndex={slashSelectedIndex}
            onSelect={applyCommand}
            onHover={setSlashSelectedIndex}
          />
        )}

        {showSkillMenu && (
          <SkillMentionMenu
            skills={filteredSkills}
            query={skillQuery}
            selectedIndex={skillSelectedIndex}
            onSelect={applySkill}
            onHover={setSkillSelectedIndex}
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
          className="max-h-40 min-h-[24px] w-full resize-none bg-transparent text-sm leading-relaxed text-white placeholder:text-subtle/60 focus:outline-none disabled:opacity-50 mb-3"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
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
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] text-micro font-semibold text-subtle hover:text-white cursor-pointer transition max-w-[160px] disabled:opacity-50"
                  title={coworkWorkspaceFolder ?? 'Select cowork workspace'}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">
                    {pickingWorkspace
                      ? 'Opening…'
                      : workspaceFolderLabel(coworkWorkspaceFolder, coworkConnectedDirs.length)}
                  </span>
                </button>

                <PermissionModeMenu
                  askMode={askMode}
                  setAskMode={handleSetAskMode}
                  showAskMenu={showAskMenu}
                  setShowAskMenu={setShowAskMenu}
                />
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
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.04] text-micro font-semibold text-subtle hover:text-white cursor-pointer transition max-w-[160px] disabled:opacity-50"
                  title={codeWorkspaceFolder ?? 'Select code workspace'}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">
                    {pickingWorkspace ? 'Opening…' : workspaceFolderLabel(codeWorkspaceFolder)}
                  </span>
                </button>

                <PermissionModeMenu
                  askMode={askMode}
                  setAskMode={handleSetAskMode}
                  showAskMenu={showAskMenu}
                  setShowAskMenu={setShowAskMenu}
                />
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
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-micro font-semibold cursor-pointer transition max-w-[160px] disabled:opacity-50',
                    designWorkspaceFolder
                      ? 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.04] text-subtle hover:text-white'
                      : 'bg-brand/15 border-brand/30 text-brand-lighter hover:bg-brand/25'
                  )}
                  title={designWorkspaceFolder ?? 'Select design project folder'}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {pickingWorkspace ? 'Opening…' : workspaceFolderLabel(designWorkspaceFolder)}
                  </span>
                </button>
              </>
            ) : activeTab === 'diagram' ? (
              <>
                <AddAttachmentMenu
                  open={showAddMenu}
                  onOpenChange={setShowAddMenu}
                  onAddFiles={() => void pickFiles()}
                  onSetWorkspace={pickWorkspaceFolder}
                  showSetWorkspace
                  setWorkspaceLabel="Attach codebase folder"
                />
                <button
                  type="button"
                  onClick={pickWorkspaceFolder}
                  disabled={pickingWorkspace}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-micro font-semibold cursor-pointer transition max-w-[160px] disabled:opacity-50',
                    diagramWorkspaceFolder
                      ? 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.04] text-subtle hover:text-white'
                      : 'bg-indigo-500/10 border-indigo-400/25 text-indigo-300 hover:bg-indigo-500/20',
                  )}
                  title={diagramWorkspaceFolder ?? 'Optional: attach workspace folder to diagram codebase'}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {pickingWorkspace ? 'Opening…' : workspaceFolderLabel(diagramWorkspaceFolder, 0, 'Attach repo')}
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

          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <ModelPicker disabled={processing} />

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
                    ? 'bg-brand text-white hover:bg-brand-light'
                    : 'bg-white/[0.06] text-subtle'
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
        <p className="mx-auto mt-2.5 max-w-3xl text-center text-2xs text-subtle/50 m-0">
          Type <span className="font-mono text-subtle/70">@</span> for skills ·{' '}
          <span className="font-mono text-subtle/70">+</span> for files & folders · Folder pill
          shows workspace
        </p>
      ) : activeTab === 'code' ? (
        <p className="mx-auto mt-2.5 max-w-3xl text-center text-2xs text-subtle/50 m-0">
          Type <span className="font-mono text-subtle/70">/</span> for commands,{' '}
          <span className="font-mono text-subtle/70">@</span> for skills · Folder pill shows active
          project
        </p>
      ) : (
        <p className="mx-auto mt-2.5 max-w-3xl text-center text-2xs text-subtle/50 m-0">
          Type <span className="font-mono text-subtle/70">/</span> for commands,{' '}
          <span className="font-mono text-subtle/70">@</span> for skills · Paste or ⌘U to attach ·
          Shift+Enter for new line
        </p>
      )}
    </div>
  );
}
