export type {
  ChatMessage,
  ChatMessageKind,
  ChatMessageRole,
  DisplayChatItem,
  MessageAttachment,
  MessageAttachmentKind,
  StagedAttachmentInput,
  ToolOutputItem,
} from '@flexcrew/client/types/chat.js';

import type { ArtifactPurpose } from '@flexcrew/core/services/skills/SkillArtifacts.js';

export interface DeliverableFile {
  purpose?: ArtifactPurpose;
  name: string;
  path: string;
}
