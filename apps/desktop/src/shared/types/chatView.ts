/** A chat of the same kind as the open one, for showing beside it. Text only, bounded by the host. */
export interface ChatViewListItem {
  name: string;
  title: string;
  /** A task is running in it right now. */
  working: boolean;
  /** Can be shown with its own composer (a Code chat beside a Code chat); otherwise read only. */
  writable: boolean;
}

export interface ChatViewSnapshot extends ChatViewListItem {
  messages: Array<{ role: 'user' | 'assistant'; text: string }>;
}
