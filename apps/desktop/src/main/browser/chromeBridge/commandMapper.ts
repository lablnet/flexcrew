import type {
  ChromeBridgeAction,
  ChromeBridgeRequest,
} from '@flexcrew/core/services/browser/chromeBridgeProtocol.js';
import { validateBrowserUrl } from '@flexcrew/core/services/datahub/nativeTemplateExecutor.js';
import type {
  ChromeBridgeConsoleEntry,
  ChromeBridgeNetworkEntry,
  ChromeBridgeTab,
} from '@flexcrew/core/types/browserProfiles.js';
import type { BrowserCommand } from '@flexcrew/core/types/datahubBrowser.js';

/** Request parameters for one bridge RPC (everything except the generated id and action). */
export type ChromeBridgeRequestParams = Omit<ChromeBridgeRequest, 'id' | 'action'>;

/**
 * The RPC port the command mapper needs from the transport. Kept minimal so the
 * mapping can be tested without sockets and the transport stays policy-free.
 */
export interface ChromeBridgeRpcPort {
  request(
    action: ChromeBridgeAction,
    params?: ChromeBridgeRequestParams,
    timeoutMs?: number,
    signal?: AbortSignal
  ): Promise<unknown>;
  refreshTabs(signal?: AbortSignal): Promise<ChromeBridgeTab[]>;
}

/** Applies Site Permissions to a URL; throws to refuse. */
export type AssertUrlAllowed = (url: string) => void;

const DEFAULT_RPC_TIMEOUT_MS = 20_000;
const MAX_WAIT_MS = 10_000;

/** Resolve after `ms`, or reject as soon as `signal` aborts. */
function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Operation aborted'));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Operation aborted'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Translates FlexCrew `BrowserCommand`s into Chrome bridge RPC actions and applies
 * the agent's policy: only http(s) navigation, only tabs in the FlexCrew group,
 * and Site Permissions checked against the URL of the tab an action really runs
 * in (including redirect targets after navigation).
 */
export class ChromeBridgeCommands {
  constructor(private readonly rpc: ChromeBridgeRpcPort) {}

  /**
   * Resolve the FlexCrew-group tab the agent is working in, check its current URL
   * with `assertAllowed`, and return the tab plus the URL that was approved. The
   * extension refuses the action if the tab has moved on from `expectedUrl`.
   */
  private async approvedAgentTab(
    assertAllowed: AssertUrlAllowed,
    signal?: AbortSignal
  ): Promise<{ tabId: number; expectedUrl: string }> {
    const tab = (await this.rpc.request('agent_tab', {}, DEFAULT_RPC_TIMEOUT_MS, signal)) as
      | { tabId?: number; url?: string }
      | undefined;
    if (typeof tab?.tabId !== 'number') {
      throw new Error('No FlexCrew tab is open in Chrome. Navigate to a URL first.');
    }
    const url = tab.url ?? '';
    assertAllowed(url);
    return { tabId: tab.tabId, expectedUrl: url };
  }

  /** Send a page action against the approved agent tab. */
  private async pageAction(
    action: ChromeBridgeAction,
    assertAllowed: AssertUrlAllowed,
    signal: AbortSignal | undefined,
    params: ChromeBridgeRequestParams = {}
  ): Promise<unknown> {
    const target = await this.approvedAgentTab(assertAllowed, signal);
    return this.rpc.request(action, { ...target, ...params }, DEFAULT_RPC_TIMEOUT_MS, signal);
  }

  /** Execute one command; throws on refusal, unsupported actions or extension errors. */
  async execute(
    command: BrowserCommand,
    assertAllowed: AssertUrlAllowed,
    signal?: AbortSignal
  ): Promise<unknown> {
    switch (command.action) {
      case 'navigate': {
        if (!command.url) throw new Error('url is required.');
        // Only http(s): file:, chrome:, javascript: and data: URLs must never reach Chrome.
        const url = validateBrowserUrl(command.url);
        assertAllowed(url);
        const result = (await this.rpc.request('navigate', { url }, DEFAULT_RPC_TIMEOUT_MS, signal)) as
          | { url?: string }
          | undefined;
        // Redirects can land on a different site than the one approved.
        if (result?.url) assertAllowed(result.url);
        return result;
      }
      case 'wait': {
        const ms = Math.min(MAX_WAIT_MS, command.milliseconds ?? 1000);
        await abortableDelay(ms, signal);
        return { waited: ms };
      }
      case 'list_tabs': {
        // The agent only sees the tabs it controls, never the rest of the user's browsing.
        const tabs = await this.rpc.refreshTabs(signal);
        return { tabs: tabs.filter((t) => t.inFlexCrewGroup) };
      }
      case 'snapshot':
      case 'screenshot':
      case 'back':
        return this.pageAction(command.action, assertAllowed, signal);
      case 'click':
        return this.pageAction('click', assertAllowed, signal, {
          selector: command.selector,
          ref: command.ref,
        });
      case 'fill':
        return this.pageAction('fill', assertAllowed, signal, {
          selector: command.selector,
          ref: command.ref,
          value: command.value,
        });
      case 'scroll':
        return this.pageAction('scroll', assertAllowed, signal, { pixels: command.pixels });
      case 'console_logs': {
        const result = (await this.pageAction('read_console', assertAllowed, signal, {
          limit: 50,
        })) as { entries?: ChromeBridgeConsoleEntry[] } | undefined;
        return { entries: result?.entries ?? [] };
      }
      case 'network_requests': {
        const result = (await this.pageAction('read_network', assertAllowed, signal, {
          limit: 50,
        })) as { entries?: ChromeBridgeNetworkEntry[] } | undefined;
        return { entries: result?.entries ?? [] };
      }
      default:
        throw new Error(
          `Action "${command.action}" is only supported in the Embedded Browser backend.`
        );
    }
  }
}
