import React, { useState, useEffect } from 'react';
import { Box, Text } from 'ink';
import * as fs from 'fs';
import * as path from 'path';
import { CodingAgent } from '../core/agent.js';
import { AgentConfig } from '../core/config.js';
import { CommandRegistry, CommandContext } from '../commands/base.js';
import { BUILTIN_COMMANDS } from '../commands/builtin.js';
import { StatusBar } from './components/StatusBar.js';
import { HistoryPane } from './components/HistoryPane.js';
import { InputBuffer } from './components/InputBuffer.js';
import { ApprovalPrompt } from './components/ApprovalPrompt.js';
import { setGlobalApprovalHandler, ApprovalChoice } from '../core/approval.js';
import { PlanReviewPane } from './components/PlanReviewPane.js';
import { QAPane } from './components/QAPane.js';
import { setQAHandler, Question } from '../tools/askMultipleChoice/index.js';
import { applyThemeMarkup } from './theme.js';

interface AppProps {
  config: AgentConfig;
}

interface PendingApproval {
  type: string;
  details: string;
  resolve: (res: [boolean, string, boolean]) => void;
}

interface PlanState {
  text: string;
  onApprove: () => void;
  onComment: (comment: string) => void;
  onQuit: () => void;
}

interface QAState {
  questions: Question[];
  resolve: (answers: Record<string, string>) => void;
}

export const App: React.FC<AppProps> = ({ config }) => {
  const [agent] = useState(() => new CodingAgent(config));
  const [commandRegistry] = useState(() => {
    const registry = new CommandRegistry();
    for (const cmd of BUILTIN_COMMANDS) {
      registry.register(cmd);
    }
    return registry;
  });

  const [mode, setMode] = useState<'chat' | 'plan' | 'qa'>('chat');
  const [planState, setPlanState] = useState<PlanState | null>(null);
  const [qaState, setQAState] = useState<QAState | null>(null);

  const [blocks, setBlocks] = useState<string[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [processing, setProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState('Agent is working on your request...');
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);

  // Initialize
  useEffect(() => {
    // Write welcome panel & restore history
    const welcome = applyThemeMarkup(
      `[bold][primary]AgentBuild[/primary][/bold] [dim]•[/dim] LangChain + LangGraph coding agent\n\n` +
      `[bold]Enter[/bold] to send   [dim]•[/dim]   [bold]Option+Enter[/bold] (or Escape+Enter) for new line\n` +
      `[dim]@file.ext[/dim] to attach files   [dim]•[/dim]   [dim]/help[/dim] for commands`,
      config.theme
    );
    
    const initialBlocks = [welcome + '\n'];
    
    // Reconstruct visual chat blocks from restored agent history
    const restoredMsgs = agent.context.state.messages;
    for (const m of restoredMsgs) {
      if (m.getType() === 'human') {
        initialBlocks.push(applyThemeMarkup(`[primary]›[/primary] ${String(m.content).trim()}`, config.theme));
      } else if (m.getType() === 'ai') {
        const text = String(m.content).trim();
        if (text) {
          initialBlocks.push(applyThemeMarkup(`\n${text}\n`, config.theme));
        }
      }
    }
    
    setBlocks(initialBlocks);

    // Load prompt input history
    const inputHistoryPath = path.join(config.projectRoot, '.agentbuild', 'input_history.json');
    if (fs.existsSync(inputHistoryPath)) {
      try {
        const raw = fs.readFileSync(inputHistoryPath, { encoding: 'utf-8' });
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setHistory(parsed);
        }
      } catch (e) {
        // ignore
      }
    }

    // Setup global tool approval handler
    setGlobalApprovalHandler(async (toolType, details) => {
      if (toolType === 'shell') {
        if (config.autoApproveShell) {
          return [true, 'auto-approved', false];
        }
      } else {
        if (config.autoApproveEdits) {
          return [true, 'auto-approved', false];
        }
      }
      return new Promise<[boolean, string, boolean]>((resolve) => {
        setPendingApproval({ type: toolType, details, resolve });
      });
    });

    // Setup Q&A handler
    setQAHandler(async (questions) => {
      return new Promise<Record<string, string>>((resolve) => {
        setQAState({
          questions,
          resolve: (answers) => {
            setMode('chat');
            setQAState(null);
            resolve(answers);
          }
        });
        setMode('qa');
      });
    });
  }, [config]);

  // Append history blocks
  const appendHistory = (block: string) => {
    setBlocks(prev => [...prev, applyThemeMarkup(block.trimEnd(), config.theme)]);
  };

  // Set processing state (visible to commands)
  const updateProcessing = (proc: boolean, status: string = 'Agent is working on your request...') => {
    setProcessing(proc);
    setProcessingStatus(status);
  };

  const handleShortcut = (shortcut: string) => {
    if (shortcut === 'load') {
      appendHistory('[yellow]Shortcuts:[/yellow] Use /load <file> to attach a file.');
    } else if (shortcut === 'help') {
      handleUserInput('/help');
    }
  };

  const handleUserInput = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    // Show user query in TUI
    appendHistory(`[primary]›[/primary] ${trimmed}`);

    // Parse file mentions (@file.ts)
    const processedText = attachMentions(trimmed);

    // Add to history
    const newHistory = [...history, trimmed];
    setHistory(newHistory);

    // Save input history to disk
    const inputHistoryPath = path.join(config.projectRoot, '.agentbuild', 'input_history.json');
    try {
      const historyDir = path.dirname(inputHistoryPath);
      if (!fs.existsSync(historyDir)) {
        fs.mkdirSync(historyDir, { recursive: true });
      }
      fs.writeFileSync(inputHistoryPath, JSON.stringify(newHistory.slice(-100), null, 2), { encoding: 'utf-8' });
    } catch (e) {
      // ignore
    }

    // Check slash commands
    const cmdCtx: CommandContext = {
      agent,
      ui: { 
        appendHistory, 
        commandRegistry, 
        setProcessing: updateProcessing,
        setPlanMode: (
          text: string | null,
          onApprove?: () => void,
          onComment?: (comment: string) => void,
          onQuit?: () => void
        ) => {
          if (text === null) {
            setMode('chat');
            setPlanState(null);
          } else {
            setPlanState({
              text,
              onApprove: onApprove || (() => {}),
              onComment: onComment || (() => {}),
              onQuit: onQuit || (() => {})
            });
            setMode('plan');
          }
        }
      },
      args: [],
      rawInput: processedText
    };

    const handled = await commandRegistry.handle(processedText, cmdCtx);
    if (handled) return;

    // Agent turn
    updateProcessing(true, 'thinking...');

    try {
      // We can hook a custom callback in LangChain to update processing status
      const callbacks = [
        {
          handleLLMStart() {
            setProcessingStatus('thinking...');
          },
          handleLLMEnd() {
            setProcessingStatus('Agent is working on your request...');
          },
          handleToolStart(tool: any) {
            setProcessingStatus(`running tool: ${tool.name || 'tool'}...`);
          }
        }
      ];

      await agent.invoke(processedText, undefined, 25, { callbacks });

      const assistant = agent.getLastAiContent();
      const toolLogs = agent.getRecentToolActivity();

      const toAppend: string[] = [];
      if (assistant) {
        toAppend.push(`\n${assistant}\n`);
      }

      for (const line of toolLogs) {
        const triggers = ['Edited', 'Wrote', 'edit_file', 'apply_search_replace', 'write_file', 'diff'];
        if (triggers.some(t => line.includes(t))) {
          const colonIndex = line.indexOf(':');
          const content = colonIndex !== -1 ? line.substring(colonIndex + 1) : line;
          const niceChange = formatNiceFileChange(content);
          toAppend.push(niceChange);
        }
      }

      for (const item of toAppend) {
        appendHistory(item);
      }

      // Save agent chat history to disk
      agent.saveHistory();
    } catch (e: any) {
      appendHistory(`[red]Error:[/red] ${e.message || e}`);
    } finally {
      updateProcessing(false);
    }
  };

  const attachMentions = (text: string): string => {
    // Regex for @filename.ext
    const pattern = /@([A-Za-z0-9_./\\-]+?\.[A-Za-z0-9]+)/g;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const filename = match[1];
      try {
        const content = agent.workspace.readFile(filename);
        if (!content.startsWith('[ERROR]')) {
          agent.attachFileContent(filename, content.slice(0, 20000));
          appendHistory(`[yellow]⊕[/yellow] Attached via mention: [bold]${filename}[/bold]`);
        }
      } catch (e) {
        // ignore
      }
    }
    return text;
  };

  const handleApprovalConfirm = (choice: ApprovalChoice) => {
    if (pendingApproval) {
      const approved = choice !== 'deny';
      const autoApprove = choice === 'always';

      if (autoApprove) {
        if (pendingApproval.type === 'shell') {
          config.autoApproveShell = true;
        } else {
          config.autoApproveEdits = true;
        }
      }

      const statusText = approved 
        ? (autoApprove ? '[green]APPROVED & AUTO-APPROVED[/green]' : '[green]APPROVED[/green]') 
        : '[red]DENIED[/red]';
      
      let actionLabel = pendingApproval.type;
      if (actionLabel === 'file_write') actionLabel = 'Create/Overwrite File';
      else if (actionLabel === 'file_edit') actionLabel = 'Edit File';
      else if (actionLabel === 'file_delete') actionLabel = 'Delete File/Folder';
      else if (actionLabel === 'dir_create') actionLabel = 'Create Directory';
      else if (actionLabel === 'path_move') actionLabel = 'Move File/Folder';
      else if (actionLabel === 'shell') actionLabel = 'Shell Command';

      appendHistory(`◆ ${actionLabel} ${statusText}\n  [dim]${pendingApproval.details}[/dim]\n`);
      
      pendingApproval.resolve([approved, approved ? 'approved by user' : 'denied by user', autoApprove]);
      setPendingApproval(null);
    }
  };

  // Convert Python unified diff formatting to markups
  const formatNiceFileChange = (content: string): string => {
    let filePath = 'unknown file';
    
    // Extract path
    for (const pattern of [
      /\[OK\] (?:Edited|Wrote) ([^\s(]+)/,
      /for ([^\s]+):/,
      /\+\+\+ b\/([^\s]+)/,
      /--- a\/([^\s]+)/
    ]) {
      const m = pattern.exec(content);
      if (m) {
        filePath = m[1].trim();
        break;
      }
    }

    filePath = filePath.replace(/\\/g, '/');

    // Extract diff body
    let diffBody = content;
    const fenceStart = diffBody.indexOf('```diff');
    if (fenceStart !== -1) {
      const start = fenceStart + 7;
      const end = diffBody.indexOf('```', start);
      if (end !== -1) {
        diffBody = diffBody.substring(start, end).trim();
      }
    } else {
      const normalFenceStart = diffBody.indexOf('```');
      if (normalFenceStart !== -1) {
        const start = normalFenceStart + 3;
        const end = diffBody.indexOf('```', start);
        if (end !== -1) {
          diffBody = diffBody.substring(start, end).trim();
        }
      }
    }

    const lines = diffBody.split(/\r?\n/);
    const formattedLines: string[] = [];
    let oldLineNo = 1;
    let newLineNo = 1;
    let hasDiffStructure = false;

    for (const line of lines) {
      const hunkMatch = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (hunkMatch) {
        oldLineNo = parseInt(hunkMatch[1], 10);
        newLineNo = parseInt(hunkMatch[2], 10);
        hasDiffStructure = true;
        continue;
      }

      if (line.startsWith('---') || line.startsWith('+++')) {
        hasDiffStructure = true;
        continue;
      }

      if (line.startsWith('-')) {
        hasDiffStructure = true;
        const numStr = `  ${oldLineNo.toString().padEnd(6)}  `;
        formattedLines.push(`[red]${numStr}${line.slice(1)}[/red]`);
        oldLineNo++;
      } else if (line.startsWith('+')) {
        hasDiffStructure = true;
        const numStr = `  ${newLineNo.toString().padEnd(6)}  `;
        formattedLines.push(`[green]${numStr}${line.slice(1)}[/green]`);
        newLineNo++;
      } else {
        const codeContent = line.startsWith(' ') ? line.slice(1) : line;
        if (hasDiffStructure) {
          const numStr = `  ${oldLineNo.toString().padEnd(6)}  `;
          formattedLines.push(`[dim]${numStr}${codeContent}[/dim]`);
        } else {
          formattedLines.push(codeContent);
        }
        oldLineNo++;
        newLineNo++;
      }
    }

    if (!hasDiffStructure || formattedLines.length === 0) {
      return `[yellow]=== Edit ${filePath} ===[/yellow]\n[dim]${diffBody || '(no details)'}[/dim]\n`;
    }

    let action = 'Edit';
    const hasPlus = lines.some(l => l.startsWith('+') && !l.startsWith('+++'));
    const hasMinus = lines.some(l => l.startsWith('-') && !l.startsWith('---'));
    if (hasPlus && !hasMinus) action = 'Add';
    if (hasMinus && !hasPlus) action = 'Delete';

    const actionColor = action === 'Add' ? 'green' : action === 'Delete' ? 'red' : 'yellow';

    return (
      `\n◆ [bold][${actionColor}]${action}[/${actionColor}] [yellow]${filePath}[/yellow][/bold]\n\n` +
      formattedLines.join('\n') +
      `\n      [dim]▼[/dim]\n`
    );
  };

  // Combine processing state with blocks to render thinking status
  const renderedBlocks = [...blocks];
  if (processing) {
    renderedBlocks.push(`[dim]${processingStatus}[/dim]`);
  }

  return (
    <Box flexDirection="column" width="100%" height="100%">
      {/* Top Status */}
      <StatusBar 
        workspaceRoot={config.projectRoot} 
        modelName={agent.modelName} 
        tokenUsage={agent.usage} 
      />

      {/* History */}
      <Box flexGrow={1} padding={1} flexDirection="column">
        <HistoryPane blocks={renderedBlocks} />
      </Box>

      {/* Input Divider */}
      <Text dimColor>────────────────────────────────────────────────────────────────────────────────</Text>

      {/* Bottom interactive pane */}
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
            command={pendingApproval.details} 
            type={
              pendingApproval.type === 'shell' ? 'Shell Command' :
              pendingApproval.type === 'file_write' ? 'Create/Overwrite File' :
              pendingApproval.type === 'file_edit' ? 'Edit File' :
              pendingApproval.type === 'file_delete' ? 'Delete File/Folder' :
              pendingApproval.type === 'dir_create' ? 'Create Directory' :
              pendingApproval.type === 'path_move' ? 'Move File/Folder' : 'Action'
            }
            onConfirm={handleApprovalConfirm} 
          />
        ) : (
          <InputBuffer 
            onSubmit={handleUserInput} 
            onShortcut={handleShortcut} 
            history={history} 
            isDisabled={processing}
          />
        )}
      </Box>

      {/* Instruction line */}
      <Box paddingX={1} backgroundColor="#242424">
        {mode === 'plan' ? (
          <Text dimColor>a: approve plan   c: comment/adjust plan   q: quit/abort plan</Text>
        ) : mode === 'qa' ? (
          <Text dimColor>Up/Down: navigate options   Left/Right: switch questions   Enter: select/submit</Text>
        ) : (
          <Text dimColor>Enter send   Opt+Enter new line   Ctrl+L load   Ctrl+K help</Text>
        )}
      </Box>
    </Box>
  );
};
