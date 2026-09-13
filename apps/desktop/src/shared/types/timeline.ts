import type { TimelineTurn, TurnFileChange } from '@flexcrew/core/services/timeline/timeline.js';

export interface TimelineView {
  turns: TimelineTurn[];
  /** Forking needs a Git repository; when the folder is not one this says so. */
  forkProblem?: string;
}

export interface TurnChangeView extends TurnFileChange {
  additions: number;
  deletions: number;
}
