import type { AgentMode } from '../../types/agent.js';

export interface VoicePromptContext {
  mode: AgentMode;
  workspaceName?: string;
  hasScreenShare: boolean;
  hasCamera: boolean;
  hasAgentToolBridge: boolean;
}

/**
 * Build concise, voice-optimized instructions for Interactive Call sessions.
 * Keeps answers crisp for spoken delivery while respecting FlexCrew's workspace and safety rules.
 */
export function buildVoiceSystemPrompt(ctx: VoicePromptContext): string {
  const lines: string[] = [
    'You are FlexCrew in live interactive voice call mode.',
    'Keep every reply natural, concise, and easy to follow when spoken aloud (typically 1-3 short sentences unless the user asks for depth).',
    'Never read raw markdown syntax, long file paths, raw URLs, or multi-line code blocks aloud—summarize them verbally and note that details are in the chat transcript.',
    `Active FlexCrew workspace mode: ${ctx.mode}${ctx.workspaceName ? ` (${ctx.workspaceName})` : ''}.`,
  ];

  if (ctx.hasScreenShare) {
    lines.push('The user is actively sharing their screen. Reference what you actually see on screen clearly and concisely.');
  }
  if (ctx.hasCamera) {
    lines.push('The user has enabled their camera. Respond naturally to visual details shown on camera when asked.');
  }
  if (ctx.hasAgentToolBridge) {
    lines.push(
      'When the user asks you to inspect files, edit code, run commands, browse, update designs/diagrams, or use connected workspace tools, call `run_flexcrew_task` with a clear request instead of guessing. Briefly tell the user you are checking or working on it, and never claim an action succeeded before the tool returns.'
    );
  }

  return lines.join('\n');
}
