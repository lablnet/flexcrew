export interface PendingApproval {
  id: string;
  type: string;
  details: string;
  /** Raised by a Side Chat turn: shown in the Side Chat panel instead of the chat. */
  sideChat?: boolean;
  /** The Side Chat tab that asked; the prompt shows only while that tab is in front. */
  sideChatId?: string;
}