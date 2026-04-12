import { useCallback } from 'react';
import { CodingAgent } from '../../agent/CodingAgent.js';
import { formatNiceFileChange } from '../utils/formatFileChange.js';
import { abortRun, createRunSignal, clearRunSignal, isRunAborted } from '../../services/interrupt.js';

export function useAgentTurn(
  agent: CodingAgent | null,
  appendHistory: (block: string) => void,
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

    try {
      const callbacks = [
        {
          handleLLMStart() {
            setProcessingStatus('thinking...');
          },
          handleLLMEnd() {
            setProcessingStatus('Agent is working on your request...');
          },
          handleToolStart(tool: any, input: string) {
            setProcessingStatus(`running tool: ${tool.name || 'tool'}...`);
            let formattedInput = '';
            if (input) {
              try {
                const parsed = JSON.parse(input);
                formattedInput = Object.entries(parsed)
                  .map(([k, v]) => {
                    const strVal = typeof v === 'object' ? JSON.stringify(v) : String(v);
                    const truncated = strVal.length > 60 ? strVal.substring(0, 60) + '...' : strVal;
                    return `${k}: ${truncated}`;
                  })
                  .join(', ');
              } catch {
                formattedInput = input.length > 60 ? input.substring(0, 60) + '...' : input;
              }
            }
            const details = formattedInput ? ` [dim](${formattedInput})[/dim]` : '';
            appendHistory(`[cyan]⚙ Running ${tool.name || 'tool'}[/cyan]${details}`);
          }
        }
      ];

      await agent.invoke(processedText, undefined, undefined, { callbacks, signal });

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
          toAppend.push(formatNiceFileChange(content));
        }
      }

      for (const item of toAppend) {
        appendHistory(item);
      }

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