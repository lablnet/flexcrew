import { DataHubOperationError } from '@flexcrew/core/services/datahub/operationErrors.js';
import type { BrowserCommand, BrowserController } from '@flexcrew/core/types/datahubBrowser.js';

/** How long an agent action waits for the user to give control back. */
export const USER_CONTROL_TIMEOUT_MS = 600_000;

/** Thrown when the user took control after an action was queued but before it started; the action waits and is offered again. */
export class ControlTakenError extends Error {
  constructor() {
    super('The user has control of the browser.');
    this.name = 'ControlTakenError';
  }
}

/** Actions that rely on what the agent last saw of the page, so they are not run after the user changed it. */
export const PAGE_DEPENDENT_ACTIONS: ReadonlySet<BrowserCommand['action']> = new Set([
  'click', 'fill', 'back', 'mouse_move', 'mouse_click', 'mouse_drag', 'mouse_scroll', 'press_key', 'type_text',
]);

/** The answer to such an action: it was not performed, and this is how the page looks now. */
export function controlReturned(action: BrowserCommand['action'], snapshot: unknown): Record<string, unknown> {
  return {
    control: 'returned',
    note: `The user had control of the page and gave it back. "${action}" was NOT performed, because the page may have changed. Look at this snapshot and decide what to do next.`,
    ...(snapshot as Record<string, unknown>),
  };
}

interface Waiter {
  resolve(): void;
  reject(error: Error): void;
}

interface ChatControl {
  owner: BrowserController;
  /** A turn is running: the agent keeps control between its actions until the turn ends. */
  inTurn: boolean;
  /** Agent actions waiting, queued or running, so control outside a turn ends with the last of them. */
  actions: number;
  /** The user had control since the agent last saw the page. */
  changedByUser: boolean;
  waiters: Set<Waiter>;
}

/**
 * Who controls each chat's browser. The agent takes control with its first action and keeps it until
 * its turn ends; only an explicit request moves control to the user and back. Pure rules, no Electron.
 */
export class BrowserControls {
  private readonly chats = new Map<string, ChatControl>();

  constructor(
    private readonly changed: (name: string) => void,
    private readonly timeoutMs = USER_CONTROL_TIMEOUT_MS
  ) {}

  private chat(name: string): ChatControl {
    let chat = this.chats.get(name);
    if (!chat) {
      chat = { owner: 'none', inTurn: false, actions: 0, changedByUser: false, waiters: new Set() };
      this.chats.set(name, chat);
    }
    return chat;
  }

  owner(name: string): BrowserController {
    return this.chats.get(name)?.owner ?? 'none';
  }

  private setOwner(name: string, chat: ChatControl, owner: BrowserController): void {
    if (chat.owner === owner) return;
    chat.owner = owner;
    this.changed(name);
  }

  beginTurn(name: string): void {
    this.chat(name).inTurn = true;
  }

  /** The turn ended or was stopped: nobody holds the browser, and an action still waiting is cancelled. */
  endTurn(name: string): void {
    const chat = this.chats.get(name);
    if (!chat) return;
    chat.inTurn = false;
    this.release(name, chat);
  }

  private release(name: string, chat: ChatControl): void {
    chat.changedByUser = false;
    const waiters = [...chat.waiters];
    chat.waiters.clear();
    this.setOwner(name, chat, 'none');
    for (const waiter of waiters)
      waiter.reject(new DataHubOperationError('CANCELLED', 'Browser request interrupted because this turn was stopped.'));
  }

  /**
   * Run one agent action once the agent has control, waiting while the user has it. An action that finds
   * the user took control before it started (`ControlTakenError`) waits and is run again. Outside a turn
   * (a template the user ran) control ends with the last action, whoever has it: nobody is left waiting.
   */
  async run<T>(name: string, signal: AbortSignal | undefined, action: () => Promise<T>): Promise<T> {
    const chat = this.chat(name);
    chat.actions++;
    try {
      for (;;) {
        await this.acquire(name, chat, signal);
        try {
          return await action();
        } catch (error) {
          if (!(error instanceof ControlTakenError)) throw error;
        }
      }
    } finally {
      chat.actions--;
      if (!chat.inTurn && chat.actions === 0) this.release(name, chat);
    }
  }

  private async acquire(name: string, chat: ChatControl, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw new DataHubOperationError('CANCELLED', 'Browser request interrupted because this turn was stopped.');
    // A loop: the user can take control again between giving it back and this action continuing.
    while (chat.owner === 'user') await this.waitForUser(chat, signal);
    this.setOwner(name, chat, 'agent');
  }

  /** The user had control since the agent last saw the page, so what the agent knows about it is old. */
  changedByUser(name: string): boolean {
    return this.chats.get(name)?.changedByUser ?? false;
  }

  /** The agent got a fresh look at the page. */
  pageSeen(name: string): void {
    const chat = this.chats.get(name);
    if (chat) chat.changedByUser = false;
  }

  private waitForUser(chat: ChatControl, signal?: AbortSignal): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const settle = (finish: () => void) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', aborted);
        chat.waiters.delete(waiter);
        finish();
      };
      const waiter: Waiter = {
        resolve: () => settle(resolve),
        reject: (error) => settle(() => reject(error)),
      };
      const aborted = () =>
        waiter.reject(new DataHubOperationError('CANCELLED', 'Browser request interrupted because this turn was stopped.'));
      const timer = setTimeout(
        () =>
          waiter.reject(
            new DataHubOperationError(
              'TIMEOUT',
              'The user still has control of the browser. Continue without it, or finish and ask them to give control back.'
            )
          ),
        this.timeoutMs
      );
      signal?.addEventListener('abort', aborted, { once: true });
      chat.waiters.add(waiter);
    });
  }

  /** The user asked for control. Only control the agent holds can be taken. */
  take(name: string): boolean {
    const chat = this.chats.get(name);
    if (chat?.owner !== 'agent') return false;
    this.setOwner(name, chat, 'user');
    return true;
  }

  /** The user gives control back; waiting actions continue. */
  giveBack(name: string): boolean {
    const chat = this.chats.get(name);
    if (chat?.owner !== 'user') return false;
    chat.changedByUser = true;
    this.setOwner(name, chat, chat.inTurn || chat.actions ? 'agent' : 'none');
    for (const waiter of [...chat.waiters]) waiter.resolve();
    return true;
  }

  forget(name: string): void {
    const chat = this.chats.get(name);
    if (!chat) return;
    this.release(name, chat);
    // A page closed during a turn can be opened again by that turn.
    if (!chat.inTurn) this.chats.delete(name);
  }
}
