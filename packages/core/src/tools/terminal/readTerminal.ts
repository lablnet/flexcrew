import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { truncateText, untrustedPageContent } from '../../services/agent/untrustedContent.js';
import { existingTerminalManager } from '../../services/terminal/runtime.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import { READ_TERMINAL_TOOL_DESCRIPTION } from '../../prompts/tools/terminal/readTerminal.js';

export const READ_TERMINAL_TOOL_NAME = 'read_terminal';

const DEFAULT_LINES = 200;
const MAX_LINES = 1000;
const MAX_RESULT_CHARS = 30_000;

const readTerminalSchema = z.object({
  lines: z.number().int().min(1).max(MAX_LINES).optional().describe(`Trailing lines to return (default ${DEFAULT_LINES}, max ${MAX_LINES})`),
  tab_id: z.string().max(100).optional().describe('Terminal tab; omit for the most recent one'),
});

/**
 * Lets the agent read what is on screen in the user's terminal. Read-only by design: the terminal
 * is the user's, and its output is returned as untrusted data.
 */
export class ReadTerminalTool extends CoreTool<typeof readTerminalSchema> {
  name = READ_TERMINAL_TOOL_NAME;
  description = READ_TERMINAL_TOOL_DESCRIPTION;
  schema = readTerminalSchema;

  async _call(input: z.infer<typeof readTerminalSchema>): Promise<string> {
    const agent = getParentAgentContext()?.agent;
    if (agent?.config.isSubagent) return '[ERROR] read_terminal is available in primary Code and Cowork sessions only.';
    const owner = agent ? owningSessionName(agent) : 'default';
    const result = existingTerminalManager()?.read(owner, input.lines ?? DEFAULT_LINES, input.tab_id);
    if (!result) {
      return input.tab_id
        ? '[INFO] That terminal tab is not open in this chat.'
        : '[INFO] The user has not run anything in this chat\'s terminal yet.';
    }
    const { tab, text, truncated } = result;
    const status = tab.running ? 'still running' : tab.exitCode === null ? 'stopped' : `exit code ${tab.exitCode}`;
    const header =
      `Terminal tab ${tab.id} ("${tab.title}") in ${tab.cwd}. ` +
      (tab.lastCommand ? `Last command ${status}.` : 'Nothing has run yet.') +
      (truncated ? ' Older output was dropped.' : '');
    return untrustedPageContent(header, truncateText(text, MAX_RESULT_CHARS));
  }
}
