import { useAppCommands } from '../../hooks/useAppCommands.js';
import { CHAT_COLUMN_WIDTH } from '@flexcrew/ui';
import { useSlashCommandMenu } from '../../hooks/useSlashCommandMenu.js';
import { useSkillMentionMenu } from '../../hooks/useSkillMentionMenu.js';
import { PermissionModeMenu } from './PermissionModeMenu.js';
import { WorktreeToggle } from './WorktreeToggle.js';
import { StartFromButtons } from './StartFromButtons.js';
import { workspaceFolderLabel } from './workspaceFolderLabel.js';
import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { ModelPicker } from '../settings/ModelPicker.js';
import { AudioLines, Send, Square, Folder } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { AgentMode, PermissionMode } from '@flexcrew/core/types/agent.js';
import type { SkillInfo, SlashCommandInfo } from '../../../../shared/types.js';
import { SlashCommandMenu } from './SlashCommandMenu.js';
import { SkillMentionMenu } from './SkillMentionMenu.js';
import { useDesktopChatInput } from '../../hooks/useDesktopChatInput.js';
import { useVoiceCallLauncher } from '../../contexts/VoiceCallContext.js';
import { AttachmentStrip } from './attachments/AttachmentStrip.js';
import { AddAttachmentMenu } from './attachments/AddAttachmentMenu.js';
import { ScreenshotDialog } from './attachments/ScreenshotDialog.js';
import { useScreenshotCapture } from '../../hooks/useScreenshotCapture.js';
import { usePromptSuggestion } from '../../hooks/usePromptSuggestion.js';
import { SUGGESTION_HINT } from '../../lib/promptSuggestion.js';
import { VoiceInputButton } from './attachments/VoiceInputButton.js';
import { DictationStatusStrip } from './attachments/DictationStatusStrip.js';
import type { WorkspaceTab } from '../../lib/workspacePicker.js';
import { useSideChatBusy } from '../sideChat/SideChatLauncher.js';
import { QueuedMessages, useQueueingComposer } from '@flexcrew/ui';
import { useDesktopQueue } from '../../lib/desktopQueue.js';
import { useResearch } from '../../contexts/ResearchContext.js';
import { ResearchChip } from './ResearchChip.js';

const PLACEHOLDER = {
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
  /** The Worktree toggle of the open chat (Code chats in a Git folder). */
  worktree?: import('../../../../shared/types/worktree.js').WorktreeState;
  onSetPermissionMode?: (mode: PermissionMode) => void;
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
  worktree,
  onSetPermissionMode,
  onInterrupt,
  onPickWorkspace,
  pickingWorkspace = false,
  designWorkspaceFolder,
  diagramWorkspaceFolder,
}: InputBarProps) {
  void agentMode;
  const sideBusy = useSideChatBusy();
  const queue = useDesktopQueue();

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
  // Research is a per-chat switch the host keeps; the + menu turns it on, the chip turns it off.
  const research = useResearch();
  const researchMenu = research.available ? { on: research.on, onToggle: research.toggle } : undefined;
  const handleSetAskMode = useCallback(
    (mode: PermissionMode) => {
      onSetPermissionMode?.(mode);
    },
    [onSetPermissionMode]
  );

  const effectiveMode = agentMode ?? (activeTab === 'code' ? 'build' : activeTab);
  const { callSupported, startCall } = useVoiceCallLauncher(effectiveMode);

  const {
    text,
    setText,
    showAddMenu,
    setShowAddMenu,
    pendingAttachments,
    addAttachments,
    removeAttachment,
    pickFiles,
    pickDirectory,
    onPaste,
    onKeyDown: baseKeyDown,
    submit,
    canSubmit,
    dictation,
  } = useDesktopChatInput({
    sessionName,
    textareaRef,
    allowDirectory: activeTab === 'code',
    busy: processing || sideBusy,
    onSend: queue.submit,
  });

  const screenshot = useScreenshotCapture({ addAttachments, fieldRef: textareaRef });

  const composer = useQueueingComposer({
    queue,
    setText,
    submit,
    baseKeyDown,
    focus: () => textareaRef.current?.focus(),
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
    baseKeyDown: composer.onKeyDown,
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

  // Suggestion chips prefill this composer; ignore when this instance is hidden (another page is showing).
  useAppCommands(command => {
    if (command.type !== 'prefill-composer') return;
    const el = textareaRef.current;
    if (!el || el.offsetParent === null) return;
    setText(command.text);
    el.focus();
  });

  const suggestion = usePromptSuggestion({ sessionName, draft: text, processing, setDraft: setText, baseKeyDown: onKeyDown });

  const onInput = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  return (
    <div className="shrink-0 px-6 pb-4 pt-2">
      <div
        data-composer
        className={cn(
          `composer relative mx-auto flex ${CHAT_COLUMN_WIDTH} flex-col rounded-3xl border border-white/[0.08] bg-surface-input p-4`,
          'shadow-sm transition-colors focus-within:border-brand/50'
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

        <QueuedMessages queue={queue} onEdit={composer.editQueued} className="mb-3" />

        <AttachmentStrip attachments={pendingAttachments} onRemove={removeAttachment} />

        <DictationStatusStrip {...dictation.strip} />

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={suggestion.onKeyDown}
          onPaste={(e) => void onPaste(e)}
          onInput={onInput}
          placeholder={queue.waiting ? composer.waitingPlaceholder : suggestion.text ? `${suggestion.text}   (${SUGGESTION_HINT})` : PLACEHOLDER[activeTab]}
          aria-description={suggestion.text ? `Suggested message: ${suggestion.text}. Press Tab to use it.` : undefined}
          rows={1}
          className="max-h-40 min-h-[24px] w-full resize-none bg-transparent text-sm leading-relaxed text-white placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap placeholder:text-subtle/60 focus:outline-none disabled:opacity-50 mb-3"
        />

        <div data-composer-controls className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {activeTab === 'cowork' ? (
              <>
                <AddAttachmentMenu
                  open={showAddMenu}
                  onOpenChange={setShowAddMenu}
                  onAddFiles={() => void pickFiles()}
                  onScreenshot={screenshot.open}
                  onSetWorkspace={pickWorkspaceFolder}
                  showSetWorkspace
                  setWorkspaceLabel="Add workspace folders"
                  research={researchMenu}
                />
                <ResearchChip />
                <button
                  type="button"
                  onClick={pickWorkspaceFolder}
                  disabled={pickingWorkspace}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-transparent hover:bg-white/[0.06] border-0 text-1xs font-semibold text-subtle hover:text-white cursor-pointer transition max-w-[160px] disabled:opacity-50"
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
                  onScreenshot={screenshot.open}
                  onSetWorkspace={pickWorkspaceFolder}
                  onAddDirectory={() => void pickDirectory()}
                  showSetWorkspace
                  showDirectory
                  research={researchMenu}
                />
                <ResearchChip />
                <button
                  type="button"
                  onClick={pickWorkspaceFolder}
                  disabled={pickingWorkspace}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-transparent hover:bg-white/[0.06] border-0 text-1xs font-semibold text-subtle hover:text-white cursor-pointer transition max-w-[160px] disabled:opacity-50"
                  title={codeWorkspaceFolder ?? 'Select code workspace'}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">
                    {pickingWorkspace ? 'Opening…' : workspaceFolderLabel(codeWorkspaceFolder)}
                  </span>
                </button>

                <WorktreeToggle state={worktree} chat={sessionName} />
                <StartFromButtons state={worktree} />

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
                  onScreenshot={screenshot.open}
                  onSetWorkspace={pickWorkspaceFolder}
                  showSetWorkspace
                  setWorkspaceLabel="Choose design folder"
                />
                <button
                  type="button"
                  onClick={pickWorkspaceFolder}
                  disabled={pickingWorkspace}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-1xs font-semibold cursor-pointer transition max-w-[160px] disabled:opacity-50',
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
                  onScreenshot={screenshot.open}
                  onSetWorkspace={pickWorkspaceFolder}
                  showSetWorkspace
                  setWorkspaceLabel="Attach codebase folder"
                />
                <button
                  type="button"
                  onClick={pickWorkspaceFolder}
                  disabled={pickingWorkspace}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-1xs font-semibold cursor-pointer transition max-w-[160px] disabled:opacity-50',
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
              <>
                <AddAttachmentMenu
                  open={showAddMenu}
                  onOpenChange={setShowAddMenu}
                  onAddFiles={() => void pickFiles()}
                  onScreenshot={screenshot.open}
                  research={researchMenu}
                />
                <ResearchChip />
              </>
            )}
          </div>

          <div className="composer-end ml-auto flex min-w-0 items-center justify-end gap-2">
            <div className="composer-model min-w-0"><ModelPicker disabled={processing} /></div>

            <div className="composer-actions flex shrink-0 items-center gap-2">
              <VoiceInputButton {...dictation.button} />

              {callSupported && (
                <button
                  type="button"
                  disabled={processing || sideBusy}
                  onClick={startCall}
                  className="h-8 w-8 rounded-full flex items-center justify-center border-0 cursor-pointer transition bg-white/[0.03] hover:bg-brand/20 text-subtle hover:text-brand-lightest disabled:opacity-40"
                  aria-label="Start interactive voice call"
                  title="Start interactive voice call (supports screen share & camera)"
                >
                  <AudioLines className="h-4 w-4" />
                </button>
              )}

              {processing && (
                <button
                  type="button"
                  onClick={onInterrupt}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-red-500/20 text-red-400 transition hover:bg-red-500/30 border-0 cursor-pointer"
                  aria-label="Stop"
                  title={queue.items.length > 0 ? 'Stop (queued messages wait until you resume)' : 'Stop'}
                >
                  <Square className="h-3 w-3 fill-current" />
                </button>
              )}
              <button
                type="button"
                onClick={() => void submit()}
                disabled={!canSubmit}
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition active:scale-95 border-0 cursor-pointer',
                  canSubmit
                    ? 'bg-brand text-brand-on hover:bg-brand-light'
                    : 'bg-white/[0.06] text-subtle'
                )}
                aria-label={queue.waiting ? (queue.submitAddsToTurn ? 'Add to this turn' : 'Add to queue') : 'Send'}
                title={queue.waiting ? composer.queueHint : 'Send'}
              >
                <Send className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <ScreenshotDialog screenshot={screenshot} />
    </div>
  );
}
