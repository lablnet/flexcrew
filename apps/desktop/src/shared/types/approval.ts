export interface PendingApproval {
  id: string;
  type: string;
  details: string;
  /** Raised by a Side Chat turn: shown in the Side Chat panel instead of the chat. */
  sideChat?: boolean;
}