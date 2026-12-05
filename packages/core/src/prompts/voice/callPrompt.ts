import type { AgentMode } from '../../types/agent.js';

/** System instructions for voice calls (Cascade turns and live OpenAI/Gemini sessions). */

export interface VoicePromptContext {
  mode: AgentMode;
  workspaceName?: string;
  hasScreenShare: boolean;
  hasCamera: boolean;
  hasAgentToolBridge: boolean;
}

/** Maximum characters of a workspace name embedded in the voice system prompt. */
const MAX_WORKSPACE_NAME_CHARS = 80;

/**
 * Reduce an untrusted workspace name to a single short, quoted line so it cannot inject
 * extra instructions into the system prompt. Returns null when nothing printable remains.
 */
export function sanitizeWorkspaceNameForPrompt(name: string | undefined): string | null {
  if (!name) return null;
  const cleaned = name
    // Control characters (incl. newlines, tabs, DEL, C1) and Unicode line/paragraph separators.
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    // Quotes and backticks would let the value escape its quoting.
    .replace(/["`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  const capped = Array.from(cleaned).slice(0, MAX_WORKSPACE_NAME_CHARS).join('').trimEnd();
  return JSON.stringify(capped.length < cleaned.length ? `${capped}…` : capped);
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
  ];
  const workspace = sanitizeWorkspaceNameForPrompt(ctx.workspaceName);
  lines.push(
    `Active FlexCrew workspace mode: ${ctx.mode}${workspace ? ` (workspace ${workspace})` : ''}.`
  );

  if (ctx.hasScreenShare) {
    lines.push('The user is actively sharing their screen. Reference what you actually see on screen clearly and concisely.');
  }
  if (ctx.hasCamera) {
    lines.push('The user has enabled their camera. Respond naturally to visual details shown on camera when asked.');
  }
  if (ctx.hasAgentToolBridge) {
    lines.push(
      'When the user asks you to inspect files, edit code, run commands, browse, update designs/diagrams, or use connected workspace tools, call `run_flexcrew_task` with a clear request instead of guessing. Briefly tell the user you are checking or working on it, and never claim an action succeeded before the tool returns. If the user asks for a new chat or session, or for work separate from the current one, set `new_session` to true: it starts in the background and you will be told when it finishes, so do not wait for a result.',
      'When the user asks you to do something in an app on their screen (open a menu, click something, fill in a form, change something in an app), call `flex_pilot` with what to do and, if they named it, the app. Say briefly that you are on it; it returns when the task ends, and the user may be asked in the app before anything risky. If the user says stop, wait or cancel while it works, call `flex_pilot_stop` at once.'
    );
  }

  return lines.join('\n');
}
