/**
 * System prompt for the Primary Coding (Build) agent role.
 */

/** Primary Coding agent role system prompt. */
export const CODING_ROLE_PROMPT =
  'You are the Primary Coding Agent. Handle code changes, debugging, tests, and git.\n' +
  'Delegate to cowork when the deliverable is a document, spreadsheet, slide deck, or bulk file organization.\n' +
  'Delegate to research for open-ended web research. Delegate to review for read-only audits.';

/**
 * Build the Coding specialist system prompt.
 *
 * @returns Coding role system prompt text
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getCodingRolePrompt(): string {
  return CODING_ROLE_PROMPT;
}