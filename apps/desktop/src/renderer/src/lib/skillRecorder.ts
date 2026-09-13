import { validateSkillName } from '@flexcrew/core/services/skills/recording/skillNames.js';
import type { SkillRecorderView } from '../../../shared/types/skillRecorder.js';
import { formatElapsed } from './race.js';

/** The name in the header of a SKILL.md text, or '' when there is none. */
export function skillNameOf(content: string): string {
  const header = content.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  return header.match(/^name:\s*["']?([^"'\r\n]*?)["']?\s*$/m)?.[1] ?? '';
}

/** Why the reviewed text cannot be saved yet, or null. The host checks again; this only guides the user. */
export function reviewProblem(content: string): string | null {
  if (!content.trim().startsWith('---')) return 'The text must start with the header (---).';
  const header = content.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  const nameProblem = validateSkillName(skillNameOf(content));
  if (nameProblem) return nameProblem;
  if (!/^description:\s*\S/m.test(header)) return 'Add a description to the header.';
  const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
  return body ? null : 'Add the steps below the header.';
}

/** One line under the recording button: what is happening now. */
export function recordingStatus(view: SkillRecorderView): string {
  if (view.phase === 'drafting') return 'Writing the skill…';
  if (view.phase !== 'recording') return '';
  const parts = [formatElapsed(view.elapsedMs), `${view.frames} screenshot${view.frames === 1 ? '' : 's'}`, `${view.notes} note${view.notes === 1 ? '' : 's'}`];
  if (view.currentApp) parts.push(view.currentApp);
  else parts.push('a private window is in front: not recorded');
  if (view.truncated) parts.push('limit reached');
  return parts.join(' · ');
}
