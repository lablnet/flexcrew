import type { AgentTool } from './agentLoop.js';

export const PLAN_PROMPT = `\n\nPlan mode is on. Do not change anything: you have no tools that write, delete or run commands. Investigate with the tools you have, then reply with a concrete step-by-step plan (files to touch, commands to run, risks) and ask the user to turn Plan mode off when they want it carried out.`;

/** Plan mode keeps only tools that change nothing: any tool that needs approval is mutating by definition. */
export const planModeTools = (tools: readonly AgentTool[]): AgentTool[] => tools.filter((entry) => !entry.approval);
