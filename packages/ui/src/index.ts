// Theme: seeds, derivation, persistence and the live controller.
export * from './theme/color.js';
export * from './theme/themes.js';
export * from './theme/themeStorage.js';
export * from './theme/themeShare.js';
export * from './theme/themeController.js';
export * from './theme/displayPrefs.js';
export * from './theme/displayController.js';

// Pure helpers.
export * from './lib/roving.js';
export * from './lib/commandPalette.js';
export * from './lib/download.js';
export * from './lib/sessionGroups.js';
export * from './lib/settingsNav.js';

// Behaviour hooks.
export * from './hooks/useTheme.js';
export * from './hooks/useThemeEditor.js';
export * from './hooks/useDisplayPrefs.js';
export * from './hooks/usePersistedFlag.js';
export * from './hooks/useContextMenu.js';
export * from './hooks/useRadioGroupKeys.js';
export * from './hooks/useDismissOnOutsideClick.js';

// Primitives.
export * from './components/ui/AppDialog.js';
export * from './components/ui/ConfirmDialog.js';
export * from './components/ui/ContextMenu.js';
export * from './components/ui/EmptyState.js';
export * from './components/ui/InlineError.js';
export * from './components/ui/SegmentedControl.js';
export * from './components/ui/Skeleton.js';

// Shell building blocks (presentational; hosts supply data and handlers).
export * from './components/shell/AppErrorScreen.js';
export * from './components/shell/AppLoadingScreen.js';
export * from './components/shell/CommandPalette.js';
export * from './components/shell/ModeSelect.js';
export * from './components/shell/PageHeader.js';
export * from './components/shell/RailButton.js';
export * from './components/shell/SessionRow.js';
export * from './components/shell/ShellRailFrame.js';
export * from './components/shell/SidebarNavItem.js';

// Shared settings building blocks.
export * from './components/settings/AppearanceSettings.js';
export * from './components/settings/SettingsLayout.js';

// Chat: message rendering stack shared by desktop and web. Hosts plug capabilities in via ChatHostProvider.
export * from './chat/contexts/ChatHostContext.js';
export * from './chat/contexts/MessageBranchingContext.js';
export * from './chat/components/ChatTranscript.js';
export * from './chat/components/CodeBlock.js';
export * from './chat/components/DiffBlock.js';
export * from './chat/components/MarkdownContent.js';
export * from './chat/components/MessageActions.js';
export * from './chat/components/MessageAttachments.js';
export * from './chat/components/MessageBubble.js';
export * from './chat/components/ToolOutputBlock.js';
export * from './chat/components/TurnStatusLine.js';
export * from './chat/components/UserMessageEditor.js';
export * from './chat/components/UserMessageText.js';
export * from './chat/components/VersionSwitcher.js';
export * from './chat/components/SlashCommandMenu.js';
export * from './chat/components/InlineApprovalView.js';
export * from './chat/components/InlineQuestionView.js';
// Message queue: messages sent while the agent works wait and go out in order (rules, hook, list).
export { MAX_QUEUED_PER_CHAT, QUEUE_REJECTION_TEXT, isAddToTurnKey, isSendNowKey } from './chat/queue/messageQueue.js';
// The pure queue rules (enqueue, nextFor, pause, ...) for hosts that keep a queue of their own, such as a chat shown beside another.
export * as messageQueueRules from './chat/queue/messageQueue.js';
export type { MessageQueueState, QueuedMessage, SendOutcome } from './chat/queue/messageQueue.js';
export * from './chat/queue/useMessageQueue.js';
export * from './chat/queue/useQueueingComposer.js';
export * from './chat/queue/MessageQueueContext.js';
export * from './chat/queue/QueuedMessages.js';
export * from './chat/hooks/useAutosizeTextarea.js';
export * from './chat/hooks/useCopyToClipboard.js';
export * from './chat/hooks/useDisclosure.js';
export * from './chat/hooks/useRunCommand.js';
export * from './chat/hooks/useToolOutput.js';
export * from './chat/hooks/useTurnTimer.js';
export * from './chat/hooks/useUserMessageControls.js';
export * from './chat/hooks/useUserMessagePreview.js';
export * from './chat/lib/chatLayout.js';
export * from './chat/lib/messageEditing.js';
export * from './chat/lib/runCommand.js';
export * from './chat/lib/pullRequestLinks.js';
export * from './chat/lib/turnTimer.js';
export * from './chat/utils/groupToolMessages.js';
export * from './chat/utils/supervisorMessage.js';

// Re-exports so apps depend on one design-system package.
export { cn } from '@lablnet/ui';
export type { ChatMessage, DisplayChatItem, ToolOutputItem, MessageAttachment } from '@flexcrew/client/types/chat.js';
