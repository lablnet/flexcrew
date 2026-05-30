/**
 * Extract human-readable text from LangChain message content.
 * Handles plain strings, Anthropic block arrays (`[{ type: 'text', text: '...' }]`),
 * OpenAI content parts, thinking blocks, and objects.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function extractTextContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!content) return '';

  if (Array.isArray(content)) {
    const texts: string[] = [];
    for (const part of content) {
      if (typeof part === 'string') {
        texts.push(part);
      } else if (part && typeof part === 'object') {
        if ('text' in part && typeof (part as { text?: unknown }).text === 'string') {
          texts.push((part as { text: string }).text);
        } else if ('content' in part && typeof (part as { content?: unknown }).content === 'string') {
          texts.push((part as { content: string }).content);
        } else if ('type' in part && (part as { type?: unknown }).type === 'thinking') {
          // Skip internal thinking blocks in final text content
          continue;
        } else {
          texts.push(JSON.stringify(part));
        }
      }
    }
    return texts.join('\n');
  }

  if (typeof content === 'object') {
    if ('text' in content && typeof (content as { text?: unknown }).text === 'string') {
      return (content as { text: string }).text;
    }
    if ('content' in content && typeof (content as { content?: unknown }).content === 'string') {
      return (content as { content: string }).content;
    }
  }

  return String(content);
}

