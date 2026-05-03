import type { AgentInstance } from '../../types/agent_instance.js';
import type { MessageAttachment } from '../../types/attachment.js';
import {
  buildDirectoryListing,
  isImageAttachment,
  readAttachmentBase64,
  readAttachmentText,
  stageAttachments,
} from './attachmentStore.js';

const MAX_TEXT_IN_CONTEXT = 20_000;

/**
 * Attach message attachments to the agent context so the model can read them.
 * Returns supplemental context for invoke (paths summary).
 */
export function ingestAttachmentsForAgent(
  agent: AgentInstance,
  attachments: MessageAttachment[],
): string {
  if (attachments.length === 0) return '';

  const notes: string[] = [
    '## User-attached files',
    'The user attached the following files to this message. Their contents are included in context (read-only).',
  ];

  for (const att of attachments) {
    if (att.kind === 'directory') {
      const listing = buildDirectoryListing(att.storedPath);
      agent.attachFileContent(`attached:${att.name}`, listing);
      notes.push(`- [directory] ${att.name} → ${att.storedPath}`);
      continue;
    }

    if (isImageAttachment(att.name, att.mimeType) || att.kind === 'image') {
      const header = `Image: ${att.name}\nPath: ${att.storedPath}`;
      agent.attachFileContent(
        `attached:${att.name}`,
        `${header}\n(Attached as a multimodal visual input block directly to the user message for visual inspection).`,
      );
      notes.push(`- [image] ${att.name} → ${att.storedPath} (visible via multimodal image input)`);
      continue;
    }

    const text = readAttachmentText(att.storedPath);
    if (text !== null) {
      const clipped = text.length > MAX_TEXT_IN_CONTEXT
        ? text.slice(0, MAX_TEXT_IN_CONTEXT) + '\n... [truncated]'
        : text;
      agent.attachFileContent(`attached:${att.name}`, clipped);
      notes.push(`- [file] ${att.name} → ${att.storedPath}`);
    } else {
      notes.push(`- [file] ${att.name} → ${att.storedPath} (binary — not inlined)`);
    }
  }

  return notes.join('\n');
}

/**
 * Stage file paths from CLI --attach or stdin file references into agent context.
 */
export function ingestAttachmentPaths(
  agent: AgentInstance,
  filePaths: string[],
  sessionStoreRoot: string,
  sessionName: string,
): MessageAttachment[] {
  const inputs = filePaths.map((p) => ({
    name: p.split(/[/\\]/).pop() ?? p,
    sourcePath: p,
  }));
  const staged = stageAttachments(sessionStoreRoot, sessionName, inputs);
  ingestAttachmentsForAgent(agent, staged);
  return staged;
}