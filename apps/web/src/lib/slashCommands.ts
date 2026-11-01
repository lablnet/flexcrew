import type { SlashCommandItem } from '@flexcrew/ui';

export const WEB_SLASH_COMMANDS: readonly SlashCommandItem[] = [
  { name: 'new', aliases: ['clear'], help: 'Start a fresh conversation' },
  { name: 'compact', aliases: ['summarize'], help: 'Replace earlier messages with a summary in this conversation' },
  { name: 'export', aliases: ['md'], help: 'Download this conversation as Markdown' },
  { name: 'mode', aliases: ['m'], usage: '<chat|code|cowork>', help: 'Switch agent mode' },
  { name: 'theme', aliases: [], usage: '<dark|light|system>', help: 'Switch appearance theme' },
  { name: 'settings', aliases: ['prefs'], usage: '[section]', help: 'Open Settings' },
  { name: 'help', aliases: ['?'], help: 'Show available slash commands and shortcuts' },
];

/** Returns matching commands when the composer text starts with `/` and has no whitespace yet. */
export function matchSlashCommands(text: string): SlashCommandItem[] | null {
  if (!text.startsWith('/') || text.includes('\n')) return null;
  const firstWord = text.slice(1);
  if (firstWord.includes(' ')) return null;
  const q = firstWord.toLowerCase();
  return WEB_SLASH_COMMANDS.filter(
    (cmd) => cmd.name.startsWith(q) || cmd.aliases.some((a) => a.startsWith(q)),
  );
}

export interface ParsedSlashCommand {
  name: string;
  args: string;
}

export function parseSlashCommand(text: string): ParsedSlashCommand | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) return null;
  const space = trimmed.indexOf(' ');
  const rawName = (space === -1 ? trimmed.slice(1) : trimmed.slice(1, space)).toLowerCase();
  const args = space === -1 ? '' : trimmed.slice(space + 1).trim();
  const matched = WEB_SLASH_COMMANDS.find((c) => c.name === rawName || c.aliases.includes(rawName));
  if (!matched) return null;
  return { name: matched.name, args };
}
