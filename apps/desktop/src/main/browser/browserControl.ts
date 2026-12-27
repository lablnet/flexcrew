import { DataHubOperationError } from '@flexcrew/core/services/datahub/operationErrors.js';
import type { BrowserController } from '@flexcrew/core/types/datahubBrowser.js';

/** How long an agent action waits for the user to give control back. */
export const USER_CONTROL_TIMEOUT_MS = 600_000;

/** Thrown when the user took control after an action was queued but before it started; the action waits and is offered again. */
export class ControlTakenError extends Error {
  constructor() {
    super('The user has control of the browser.');
    this.name = 'ControlTakenError';
  }
}

interface Waiter {
  resolve(): void;
  reject(error: Error): void;
}

interface ChatControl {
  owner: BrowserController;
  /** A turn is running: the agent keeps control between its actions until the turn ends. */
  inTurn: boolean;
  /** Agent actions queued or running, so control outside a turn ends with the last of them. */
  actions: number;
  /** The user had control since the agent last acted, so what the agent knows about the page is old. */
  returned: boolean;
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
      chat = { owner: 'none', inTurn: false, actions: 0, returned: false, waiters: new Set() };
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
    chat.returned = false;
    const waiters = [...chat.waiters];
    chat.waiters.clear();
    this.setOwner(name, chat, 'none');
    for (const waiter of waiters)
      waiter.reject(new DataHubOperationError('CANCELLED', 'Browser request interrupted because this turn was stopped.'));
  }

  /**
   * Get control for one agent action, waiting while the user has it. Resolves to true when the user had
   * control since the agent's last action. Every successful call is paired with one `actionDone`.
   */
  async acquire(name: string, signal?: AbortSignal): Promise<boolean> {
    const chat = this.chat(name);
    if (signal?.aborted) throw new DataHubOperationError('CANCELLED', 'Browser request interrupted because this turn was stopped.');
    let returned = chat.returned;
    // A loop: the user can take control again between giving it back and this action continuing.
    while (chat.owner === 'user') {
      await this.waitForUser(chat, signal);
      returned = true;
    }
    chat.actions++;
    chat.returned = false;
    this.setOwner(name, chat, 'agent');
    return returned;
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

  /** An action finished. Outside a turn (a template the user ran) control ends with the last action. */
  actionDone(name: string): void {
    const chat = this.chats.get(name);
    if (!chat) return;
    chat.actions = Math.max(0, chat.actions - 1);
    if (!chat.inTurn && chat.actions === 0 && chat.owner === 'agent') this.release(name, chat);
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
    chat.returned = true;
    this.setOwner(name, chat, chat.inTurn || chat.waiters.size ? 'agent' : 'none');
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
