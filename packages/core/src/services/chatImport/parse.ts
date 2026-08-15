import type { ChatImportSource, ImportedConversation, ParsedChatExport } from '../../types/chatImport.js';
import type { ExportFile } from './archive.js';
import { isChatGptConversation, parseChatGptConversation } from './chatgpt.js';
import { isClaudeConversation, parseClaudeConversation } from './claude.js';
import { CHAT_IMPORT_LIMITS } from './limits.js';

const NOTES: Record<ChatImportSource, string[]> = {
  chatgpt: [
    'Each chat is imported as the version you last saw. Earlier edits and regenerated answers are not imported.',
    'Images, files, code runs and web browsing results are not imported. Canvas documents are kept as text.',
  ],
  claude: [
    'Claude exports do not include uploaded files. Pasted text and text Claude read from documents are kept, other files only by name.',
    'Artifacts are kept as text. Thinking and other tool steps are not imported.',
  ],
};

/**
 * Turn the conversation files of a ChatGPT or Claude export into importable conversations.
 * The source is recognised from the data itself, not the file name. Conversations from one
 * export only, so a mixed or unknown file is refused with a readable reason.
 */
export function parseChatExport(files: ExportFile[], now: () => Date = () => new Date()): ParsedChatExport {
  const fallbackTime = now().toISOString();
  const items: unknown[] = [];
  for (const file of files) {
    let value: unknown;
    try {
      value = JSON.parse(file.text);
    } catch {
      throw new Error(`${file.path} is not valid JSON. Download the export again.`);
    }
    if (!Array.isArray(value)) throw new Error(`${file.path} is not a list of conversations. Choose the conversations file from your export.`);
    items.push(...value);
    if (items.length > CHAT_IMPORT_LIMITS.maxConversations) throw new Error(`This export has more than ${CHAT_IMPORT_LIMITS.maxConversations.toLocaleString('en-US')} conversations, which is more than FlexCrew can import at once.`);
  }
  const source = detectSource(items);
  const parse = source === 'chatgpt' ? parseChatGptConversation : parseClaudeConversation;
  const isConversation = source === 'chatgpt' ? isChatGptConversation : isClaudeConversation;
  const conversations: ImportedConversation[] = [];
  const seen = new Set<string>();
  let empty = 0;
  for (const item of items) {
    // ChatGPT folder and project records sit in the same list without a `mapping`; they are not chats.
    if (!isConversation(item)) continue;
    const conversation = parse(item as Record<string, unknown>, fallbackTime);
    if (!conversation) empty++;
    else if (!seen.has(conversation.sourceId)) {
      seen.add(conversation.sourceId);
      conversations.push(conversation);
    }
  }
  if (!conversations.length) throw new Error('No conversations with messages were found in this export.');
  conversations.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  return { source, conversations, emptyConversations: empty, notes: NOTES[source] };
}

function detectSource(items: unknown[]): ChatImportSource {
  const chatgpt = items.some(isChatGptConversation);
  const claude = items.some(isClaudeConversation);
  if (chatgpt && claude) throw new Error('This file mixes ChatGPT and Claude conversations. Import each export separately.');
  if (chatgpt) return 'chatgpt';
  if (claude) return 'claude';
  throw new Error('This file is not a ChatGPT or Claude export. Choose the .zip (or conversations.json) you downloaded from ChatGPT or Claude.');
}
