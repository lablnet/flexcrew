/**
 * LLM-based supervisor that routes user tasks to the best specialist role.
 */
import { AgentRole } from '../../types/agent.js';
import { AgentRuntime } from '../../types/agent_runtime.js';

const VALID_ROLES: AgentRole[] = ['coding', 'cowork', 'research', 'review', 'test-runner'];

/**
 * Classify user input to the best agent role before invoke.
 *
 * @param agent Primary agent runtime (used for side LLM call)
 * @param userInput Raw user task text
 * @returns Resolved specialist role
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export async function classifyTaskRole(
  agent: AgentRuntime,
  userInput: string
): Promise<AgentRole> {
  const current = agent.role;
  const prompt = [
    'Classify this user task for a multi-agent system.',
    `Current mode: ${agent.agentMode}, current role: ${current}.`,
    'Reply with ONLY one word: coding, cowork, research, review, or test-runner.',
    'coding = code/git/tests. cowork = documents/files/reports. research = web-only.',
    'review = read-only audit. test-runner = run tests only.',
    `Task: ${userInput}`,
  ].join('\n');

  try {
    const raw = (await agent.askSideQuestion(prompt)).trim().toLowerCase();
    const match = VALID_ROLES.find((r) => raw.includes(r));
    if (match) return match;
  } catch {
    // fall through
  }
  return current;
}