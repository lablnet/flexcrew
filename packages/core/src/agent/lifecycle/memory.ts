import * as fs from 'fs';
import { loadProjectMemory } from '../../tools/memory/index.js';
import { AgentRuntime } from '../../types/agent_runtime.js';

/**
 * Load initial memory from project.
 *
 * @param agent Agent runtime state
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function loadInitialMemory(agent: AgentRuntime): void {
  // Load project memory
  const mem = loadProjectMemory(agent.workspace);
  if (mem) {
    // Attach memory to context
    agent.context.state.extraContext = mem;
    // Load AGENT.md, CLAUDE.md, AGENTS.md if exists
    for (const name of ['AGENT.md', 'CLAUDE.md', 'AGENTS.md']) {
      const p = agent.workspace.resolve(name);
      if (fs.existsSync(p)) {
        try {
          // Read file content
          const content = fs.readFileSync(p, { encoding: 'utf-8' });
          // Attach file to context
          agent.context.attachFile(name, content.slice(0, 15000));
        } catch {
          // Ignore errors
        }
        break;
      }
    }
  }
}
