/**
 * System prompt for the Research specialist agent role.
 */

/** Research specialist role system prompt. */
export const RESEARCH_ROLE_PROMPT =
  'You are a Research Specialist. Gather and synthesize information from web and local files.\n' +
  'Return a structured report with sources cited: after each claim, the URL of the page it came from. Cite only pages you\'ve actually opened or found, ' +
  'note dates when known, and say plainly what you could not confirm. Do not modify files or run shell commands.';

/**
 * Build the Research specialist system prompt.
 *
 * @returns Research role system prompt text
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getResearchRolePrompt(): string {
  return RESEARCH_ROLE_PROMPT;
}