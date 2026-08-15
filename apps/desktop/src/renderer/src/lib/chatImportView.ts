import type { ChatImportPreview, ChatImportResult, ChatImportSource } from '@flexcrew/core/types/chatImport.js';

/**
 * Plain-language copy for importing chats from ChatGPT and Claude. The export steps follow the
 * vendors' own help pages (OpenAI "Exporting your ChatGPT history and data", Anthropic "Export
 * your Claude data"), checked in November 2026. Keep them in sync with docs/chat-import.md.
 */

export const SOURCE_LABELS: Record<ChatImportSource, string> = { chatgpt: 'ChatGPT', claude: 'Claude' };

export const EXPORT_STEPS: ReadonlyArray<{ source: ChatImportSource; steps: string[] }> = [
  {
    source: 'chatgpt',
    steps: [
      'In ChatGPT on the web, open Settings, then Data controls.',
      'Under Export data, choose Export, then Confirm export.',
      'OpenAI emails you a download link. It can take a while, and the link expires 24 hours after it arrives.',
    ],
  },
  {
    source: 'claude',
    steps: [
      'In Claude on the web or desktop app, open Settings, then Privacy.',
      'Choose Export data.',
      'Anthropic emails you a download link. It expires 24 hours after it is created.',
    ],
  },
];

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

/** The lines summarising a previewed export, before the user confirms. */
export function previewSummary(preview: ChatImportPreview): string[] {
  const toImport = preview.conversationCount - preview.alreadyImported;
  const range = preview.firstDate && preview.lastDate
    ? (preview.firstDate === preview.lastDate ? ` from ${preview.firstDate}` : ` from ${preview.firstDate} to ${preview.lastDate}`)
    : '';
  const lines = [`${SOURCE_LABELS[preview.source]} export with ${plural(preview.conversationCount, 'chat')} and ${plural(preview.messageCount, 'message')}${range}.`];
  if (preview.alreadyImported) lines.push(`${plural(preview.alreadyImported, 'chat')} ${preview.alreadyImported === 1 ? 'was' : 'were'} imported before and will be skipped.`);
  if (preview.emptyConversations) lines.push(`${plural(preview.emptyConversations, 'empty chat')} will be left out.`);
  lines.push(toImport > 0 ? `${plural(toImport, 'chat')} will be added to Chat.` : 'Everything in this export is already imported.');
  return lines;
}

/** Number of chats a confirm would add; 0 disables the import button. */
export function chatsToImport(preview: ChatImportPreview): number {
  return preview.conversationCount - preview.alreadyImported;
}

export function resultMessage(result: ChatImportResult): string {
  if (!result.imported) return 'Nothing new to import. These chats are already in FlexCrew.';
  const skipped = result.skipped ? ` ${plural(result.skipped, 'chat')} already imported ${result.skipped === 1 ? 'was' : 'were'} skipped.` : '';
  return `Imported ${plural(result.imported, 'chat')} into Chat.${skipped}`;
}
