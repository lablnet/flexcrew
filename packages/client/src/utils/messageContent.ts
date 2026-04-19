import { ParsedMessageContent } from '../types/message.js';

export type { ParsedMessageContent } from '../types/message.js';

export function parseMessageContent(content: any): ParsedMessageContent {
  let thoughts = '';
  let text = '';

  if (typeof content === 'string') {
    text = content;
  } else if (Array.isArray(content)) {
    for (const part of content) {
      if (part && typeof part === 'object') {
        if (part.type === 'text' && typeof part.text === 'string') {
          text += part.text + '\n';
        } else if (part.type === 'thinking' && typeof part.thinking === 'string') {
          thoughts += part.thinking + '\n';
        }
      }
    }
  }

  return {
    thoughts: thoughts.trim(),
    text: text.trim(),
  };
}

export function extractTextMessageContent(content: any): string {
  const { thoughts, text } = parseMessageContent(content);
  if (thoughts && text) {
    return `[dim]Thinking: ${thoughts}[/dim]\n\n${text}`;
  }
  if (thoughts) {
    return `[dim]Thinking: ${thoughts}[/dim]`;
  }
  return text;
}
