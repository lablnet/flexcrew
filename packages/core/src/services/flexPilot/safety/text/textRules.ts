/**
 * The typed-text rules of the safety gate as one `TextRules` function:
 * dangerous shell text, Windows shell commands on a Windows client, a command
 * that starts another desktop agent, and text spelled in `$'...'` escapes.
 */

import type { DesktopPlatform } from '../../../../types/desktopControl.js';
import type { TextRules } from '../keyRules.js';
import { PILOT_NAME } from '../../product.js';
import { verdict } from '../verdict.js';
import { startsAgent } from './agentCommand.js';
import { denyText, windowsDeny } from './denyPatterns.js';
import { ansiCSpellsCommand, ESCAPED_REASON } from './shellReadings.js';

export const AGENT_REASON = `starts another ${PILOT_NAME} agent`;
export const AGENT_CHECKS_OFF_REASON = `starts another ${PILOT_NAME} agent with its checks off`;
export const SHELL_REASON = 'dangerous shell text';

/**
 * The deny and agent rules for typed text, on one `type` line or on the
 * whole line typed before a Return. The Windows check reads the raw text:
 * normalizeForDeny drops backslashes, which are path separators there.
 */
export const textRules: TextRules = (text: string, platform: DesktopPlatform) => {
  if (denyText(text) || (platform === 'win32' && windowsDeny(text))) return verdict('deny', SHELL_REASON);
  const agent = startsAgent(text);
  if (agent === 'deny') return verdict('deny', AGENT_CHECKS_OFF_REASON);
  if (agent === 'confirm') return verdict('confirm', AGENT_REASON);
  // A $'...' whose escape spells a letter or digit asks, whatever the quoting
  // around it: it catches what the readings above may miss.
  if (ansiCSpellsCommand(text)) return verdict('confirm', ESCAPED_REASON);
  return null;
};
