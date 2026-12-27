import { PULL_REQUEST_FEEDBACK_TOOL_NAME, pullRequestFeedbackTool } from './pullRequestFeedback.js';

export { PULL_REQUEST_FEEDBACK_TOOL_NAME };

/** Tools that read the chat's pull requests; primary Code and Cowork agents only (`builder.ts`). */
export const PULL_REQUEST_TOOL_NAMES = [PULL_REQUEST_FEEDBACK_TOOL_NAME];

export const PULL_REQUEST_TOOLS = [pullRequestFeedbackTool];
