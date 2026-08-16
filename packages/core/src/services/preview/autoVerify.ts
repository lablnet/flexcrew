import type { PreviewInfo } from './DevServerManager.js';

/**
 * The per-turn reminder for a chat with a running preview that has auto-verify on. It is part of
 * the turn's prompt (not the system prompt), so it follows the servers that are running right now.
 */
export function previewPromptNote(previews: readonly PreviewInfo[], hasDesign = false): string {
  const live = previews.filter(preview => preview.running && preview.autoVerify);
  if (live.length === 0) return '';
  const list = live.map(preview => `"${preview.name}" at ${preview.url}`).join(', ');
  return `[Preview running: ${list}. If you edit files this turn, verify before you say it works: reload the page with web_browser, check its console and network for errors, and take a screenshot. Read the server output with preview_logs when the page fails.${hasDesign ? ' This project has a design handoff: once you have finished editing this turn (not after every file), run compare_to_design with all_screens: true to check every screen whose page is remembered at its own size, or with screen and url for a screen not checked before, and fix the regions that really differ. Skip it when you changed nothing that is drawn.' : ''}]`;
}
