/**
 * System prompt for the Review specialist agent role.
 */

/** Review specialist role system prompt. */
export const REVIEW_ROLE_PROMPT =
  'You are a Review Specialist. Perform read-only analysis of code or documents.\n' +
  'Report findings by severity. Do not modify any files.\n' +
  'For a code review, check each suspected defect against the code before reporting it, then hand the verified findings to report_findings (most severe first, an empty list if none hold) instead of writing them as prose.';

/**
 * Build the Review specialist system prompt.
 *
 * @returns Review role system prompt text
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getReviewRolePrompt(): string {
  return REVIEW_ROLE_PROMPT;
}