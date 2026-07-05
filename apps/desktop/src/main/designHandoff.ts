/**
 * Desktop adapter for the "Code it" handoff: finds the design chat, makes sure Code mode has a
 * project folder, writes the handoff package (core service) and opens a new code chat that starts
 * from the generated prompt. All content decisions live in core `designHandoff.ts`.
 */
import { isDesignSessionName } from '@flexcrew/core/utils/sessionNames.js';
import { transcriptFromMessages, writeDesignHandoff, type SavedMessage } from '@flexcrew/core/services/design/designHandoff.js';
import type { DesignDocument } from '@flexcrew/core/types/design.js';
import type { DesignHandoffResult } from '../shared/types/workspace.js';

export interface DesignHandoffDeps {
  /** Active chat name and whether the agent is mid-turn. */
  current(): { sessionName: string; processing: boolean } | null;
  loadDesign(sessionName: string): DesignDocument;
  loadMessages(sessionName: string): Promise<SavedMessage[]>;
  sessionTitle(sessionName: string): Promise<string | null>;
  codeWorkspaceFolder(): string | null;
  /** Asks the user for the project folder; null when they cancel. */
  pickCodeFolder(): Promise<string | null>;
  setCodeWorkspaceFolder(folder: string): void;
  /** Opens a fresh code chat in the current code workspace. */
  openCodeChat(): Promise<unknown>;
  /** Starts the first turn of the code chat with the files attached. Must not wait for the turn to finish. */
  startTurn(message: string, attachmentPaths: string[]): void;
}

export async function handoffDesignToCode(deps: DesignHandoffDeps): Promise<DesignHandoffResult> {
  const current = deps.current();
  if (!current || !isDesignSessionName(current.sessionName)) {
    throw new Error('Open a design chat first.');
  }
  if (current.processing) throw new Error('Wait for the design agent to finish, then try again.');

  // Fail on an empty design before asking for a folder or leaving the design chat.
  const doc = deps.loadDesign(current.sessionName);
  if (!doc.artboards.some((a) => a.elements.length > 0)) {
    throw new Error('This design is still empty. Ask the design agent to build something first.');
  }

  let folder = deps.codeWorkspaceFolder();
  if (!folder) {
    folder = await deps.pickCodeFolder();
    if (!folder) return { status: 'cancelled' };
    deps.setCodeWorkspaceFolder(folder);
  }

  const transcript = transcriptFromMessages(await deps.loadMessages(current.sessionName));
  const pkg = writeDesignHandoff(
    { doc, sessionName: current.sessionName, sessionTitle: await deps.sessionTitle(current.sessionName), transcript },
    folder,
  );

  await deps.openCodeChat();
  deps.startTurn(pkg.message, pkg.attachments);
  return { status: 'started', folder, handoffDir: pkg.dir };
}
