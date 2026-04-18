import { useCallback } from 'react';
import { CodingAgent } from '../../agent/CodingAgent.js';
import { formatNiceFileChange } from '../utils/formatFileChange.js';
import { abortRun, createRunSignal, clearRunSignal, isRunAborted } from '../../services/interrupt.js';
import { parseMessageContent, extractTextMessageContent } from '../utils/messageContent.js';

export function useAgentTurn(
  agent: CodingAgent | null,
  appendHistory: (block: string) => void,
  updateLastHistoryBlock: (block: string) => void,
  updateProcessing: (proc: boolean, status?: string) => void,
  setProcessingStatus: (status: string) => void
) {
  const attachMentions = useCallback((text: string): string => {
    if (!agent) return text;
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
      } catch {
        // ignore
      }
    }
    return text;
  }, [agent, appendHistory]);

  const runAgentTurn = useCallback(async (processedText: string) => {
    if (!agent) return;
    updateProcessing(true, 'thinking...');
    const signal = createRunSignal();
    const startIndex = agent.context.state.messages.length;
    const startTime = Date.now();
    try {
      let streamedText = '';
      let printedToolMessagesCount = 0;

      const printNewToolMessages = () => {
        const newMessages = agent.context.state.messages.slice(startIndex);
        const toolMessages = newMessages.filter(m => m.getType() === 'tool');

        while (printedToolMessagesCount < toolMessages.length) {
          const m = toolMessages[printedToolMessagesCount];
          const name = (m as any).name || 'tool';
          const content = String(m.content);
          const triggers = ['Edited', 'Wrote', 'edit_file', 'apply_search_replace', 'write_file', 'diff'];
          if (triggers.some(t => content.includes(t) || name.includes(t))) {
            appendHistory(formatNiceFileChange(content));
          }
          printedToolMessagesCount++;
        }
      };

      const callbacks = [
        {
          handleLLMStart() {
            setProcessingStatus('thinking...');
            streamedText = '';
            printNewToolMessages();
            appendHistory('[dim]◆ Thought[/dim]');
          },
          handleLLMNewToken(token: string) {
            streamedText += token;
            updateLastHistoryBlock(`[dim]◆ Thought[/dim]\n[dim]${streamedText}[/dim]`);
          },
          handleLLMEnd(output: any) {
            setProcessingStatus('Agent is working on your request...');
            const message = output.generations?.[0]?.[0]?.message;
            if (message) {
              const { thoughts, text } = parseMessageContent(message.content);
              if (thoughts && text) {
                updateLastHistoryBlock(`[dim]◆ Thought[/dim]\n[dim]Thinking: ${thoughts}[/dim]\n\n${text}`);
              } else if (thoughts) {
                updateLastHistoryBlock(`[dim]◆ Thought[/dim]\n[dim]Thinking: ${thoughts}[/dim]`);
              } else if (text) {
                updateLastHistoryBlock(text);
              } else {
                updateLastHistoryBlock('');
              }
            }
            streamedText = '';
          },
          handleToolStart(tool: any, input: string) {
            setProcessingStatus(`running tool: ${tool.name || 'tool'}...`);
            streamedText = '';
            
            let action = tool.name || 'Tool';
            let target = '';
            
            try {
              const parsed = JSON.parse(input);
              if (parsed.path) target = parsed.path;
              else if (parsed.command) target = parsed.command;
              else if (parsed.query) target = parsed.query;
              else if (parsed.instruction) target = parsed.instruction;
              else target = Object.values(parsed)[0] as string || '';
            } catch {
              target = input;
            }

            // Map tool names to nice verbs
            if (action === 'read_file') action = 'Read';
            else if (action === 'write_file') action = 'Write';
            else if (action === 'edit_file' || action === 'apply_search_replace') action = 'Edit';
            else if (action === 'run_command' || action === 'execute_command') action = 'Run';
            else if (action === 'web_search') action = 'Search';
            else {
              // Title case
              action = action.replace(/_/g, ' ');
              action = action.charAt(0).toUpperCase() + action.slice(1);
            }

            appendHistory(`[bold]◆ ${action}[/bold] [dim]${target}[/dim]`);
          }
        }
      ];

      await agent.invoke(processedText, undefined, undefined, { callbacks, signal });

      printNewToolMessages();

      const duration = ((Date.now() - startTime) / 1000).toFixed(1);
      appendHistory(`[dim]✓ Turn completed in ${duration}s.[/dim]`);
      agent.saveHistory();
    } catch (e: any) {
      if (isRunAborted(signal) || e.message === 'Interrupted') {
        appendHistory('[yellow]Interrupted[/yellow]');
      } else {
        appendHistory(`[red]Error:[/red] ${e.message || e}`);
      }
    } finally {
      clearRunSignal();
      updateProcessing(false);
    }
  }, [agent, appendHistory, updateProcessing, setProcessingStatus]);

  const interruptAgent = useCallback(() => {
    abortRun();
    updateProcessing(false);
  }, [updateProcessing]);

  return { attachMentions, runAgentTurn, interruptAgent };
}