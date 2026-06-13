import React, { useState, useMemo, useEffect } from 'react';
import { Box, Text } from 'ink';
import { StatusBar } from './components/StatusBar.js';
import { HistoryPane } from './components/HistoryPane.js';
import { InputBuffer } from './components/InputBuffer.js';
import { ApprovalPrompt } from './components/ApprovalPrompt.js';
import { PlanReviewPane } from './components/PlanReviewPane.js';
import { QAPane } from './components/QAPane.js';
import { SessionDivider } from './components/SessionDivider.js';
import { AppProps } from './types/index.js';
import { useAgentBootstrap } from '@flexcrew/client/hooks/useAgentBootstrap.js';
import { useChatHistory } from './hooks/useChatHistory.js';
import { useProcessing } from '@flexcrew/client/hooks/useProcessing.js';
import { useApprovalFlow } from '@flexcrew/client/hooks/useApprovalFlow.js';
import { usePlanReview } from '@flexcrew/client/hooks/usePlanReview.js';
import { AppMode } from '@flexcrew/client/types/mode.js';
import { useQASession } from '@flexcrew/client/hooks/useQASession.js';
import { useAgentTurn } from '@flexcrew/client/hooks/useAgentTurn.js';
import { useUserInput } from './hooks/useUserInput.js';
import { formatSubagentStatusLabel } from '@flexcrew/core/services/agent/subagentRegistry.js';

function approvalTypeLabel(type: string): string {
  switch (type) {
    case 'skill_network': return 'Skill Network Access';
    case 'shell': return 'Shell Command';
    case 'file_write': return 'Create/Overwrite File';
    case 'file_edit': return 'Edit File';
    case 'file_delete': return 'Delete File/Folder';
    case 'dir_create': return 'Create Directory';
    case 'path_move': return 'Move File/Folder';
    default: return 'Action';
  }
}

export const App: React.FC<AppProps> = ({ config }) => {
  const { agent, commandRegistry, ready, reloadExtensions, reloadMcp } = useAgentBootstrap(config);
  const { blocks, history, appendHistory, updateLastHistoryBlock, collapseOldDiffBlocks, persistInputHistory, rebuildHistory } = useChatHistory(config, agent);
  const { processing, processingStatus, updateProcessing, setProcessingStatus } = useProcessing();
  const { pendingApproval, handleApprovalConfirm } = useApprovalFlow(config, appendHistory);

  const [mode, setMode] = useState<AppMode>('chat');
  const { planState, setPlanMode } = usePlanReview(setMode);
  const { qaState } = useQASession(setMode);
  const [dividerLabel, setDividerLabel] = useState('ready');
  const modeLabel = config.agentMode === 'cowork' ? 'cowork' : 'build';

  useEffect(() => {
    const timer = setInterval(() => {
      setDividerLabel(formatSubagentStatusLabel());
    }, 400);
    return () => clearInterval(timer);
  }, []);

  const uiApi = useMemo(() => ({
    appendHistory,
    commandRegistry: commandRegistry!,
    setProcessing: updateProcessing,
    rebuildHistory,
    reloadExtensions,
    reloadMcp,
    setPlanMode,
    collapseOldDiffBlocks
  }), [appendHistory, commandRegistry, updateProcessing, rebuildHistory, reloadExtensions, reloadMcp, setPlanMode, collapseOldDiffBlocks]);

  const { attachMentions, runAgentTurn, interruptAgent } = useAgentTurn(agent, appendHistory, updateLastHistoryBlock, updateProcessing, setProcessingStatus);
  const { handleUserInput, handleShortcut } = useUserInput(
    agent,
    uiApi,
    appendHistory,
    persistInputHistory,
    attachMentions,
    runAgentTurn
  );

  if (!ready || !agent || !commandRegistry) {
    return (
      <Box flexDirection="column" width="100%" height="100%" padding={1}>
        <Text dimColor>Loading plugins and skills...</Text>
      </Box>
    );
  }

  const renderedBlocks = [...blocks];
  if (processing) {
    renderedBlocks.push(`[dim]${processingStatus}[/dim]`);
  }

  const rightLabel = processing
    ? `${modeLabel} · ${processingStatus}`
    : `${modeLabel} · ${dividerLabel}`;

  return (
    <Box flexDirection="column" width="100%" height="100%">
      <StatusBar
        workspaceRoot={config.projectRoot}
        modelName={agent.modelName}
        tokenUsage={agent.usage}
      />

      <Box flexGrow={1} paddingX={1} paddingY={0} flexDirection="column" overflow="hidden">
        <HistoryPane blocks={renderedBlocks} />
      </Box>

      <SessionDivider rightLabel={rightLabel} />

      <Box paddingX={1} marginBottom={1}>
        {mode === 'plan' && planState ? (
          <PlanReviewPane
            planText={planState.text}
            onApprove={planState.onApprove}
            onComment={planState.onComment}
            onQuit={planState.onQuit}
          />
        ) : mode === 'qa' && qaState ? (
          <QAPane
            questions={qaState.questions}
            onSubmit={qaState.resolve}
          />
        ) : pendingApproval ? (
          <ApprovalPrompt
            allowAlways={pendingApproval.type !== 'skill_network'}
            command={pendingApproval.details}
            type={approvalTypeLabel(pendingApproval.type)}
            onConfirm={handleApprovalConfirm}
          />
        ) : (
          <InputBuffer
            onSubmit={handleUserInput}
            onShortcut={handleShortcut}
            onInterrupt={interruptAgent}
            history={history}
            isDisabled={processing}
          />
        )}
      </Box>

      <Box paddingX={1} backgroundColor="#242424">
        {mode === 'plan' ? (
          <Text dimColor>a: approve plan   c: comment/adjust plan   q: quit/abort plan</Text>
        ) : mode === 'qa' ? (
          <Text dimColor>Up/Down: navigate options   Left/Right: switch questions   Enter: select/submit</Text>
        ) : (
          <Text dimColor>Enter send   drag select · Cmd/Ctrl+C/V copy/paste   wheel scroll   Esc interrupt   Ctrl+K help</Text>
        )}
      </Box>
    </Box>
  );
};