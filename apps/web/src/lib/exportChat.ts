import { downloadFile, type ChatMessage } from '@flexcrew/ui';

/** Formats a conversation into clean Markdown. */
export function chatToMarkdown(title: string, messages: readonly ChatMessage[]): string {
  const lines: string[] = [`# ${title || 'FlexCrew Conversation'}`, ''];
  for (const msg of messages) {
    if (msg.role === 'tool' || msg.role === 'system') continue;
    const heading = msg.role === 'user' ? '## You' : '## FlexCrew';
    lines.push(heading, '', msg.content.trim(), '');
  }
  return lines.join('\n').trim() + '\n';
}

/** Downloads the conversation as a `.md` file. */
export function exportChatMarkdown(title: string, messages: readonly ChatMessage[]): void {
  const slug = (title || 'chat').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chat';
  downloadFile(`${slug}.md`, chatToMarkdown(title, messages), 'text/markdown;charset=utf-8');
}
