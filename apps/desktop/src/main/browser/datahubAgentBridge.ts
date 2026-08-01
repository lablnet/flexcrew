import type { DataHubBrowserBridge } from '@flexcrew/core/types/datahubBrowser.js';

/** The slice of the browser service the bridge needs; the service itself satisfies it. */
export type AgentBrowserService = DataHubBrowserBridge & {
  isShowing(sessionName: string): boolean;
  backgroundCommand: DataHubBrowserBridge['command'];
};

/**
 * Agent access to the DataHub browser. While the pane shows a chat's page the agent works on it
 * in view; otherwise (the chat was parked in the background, or the pane is closed) the same page is
 * used out of view instead of failing, so a DataHub chat keeps working when another chat is opened.
 * Templates still run through `execute`, which keeps its own visibility rules.
 */
export function createAgentBrowserBridge(service: AgentBrowserService): DataHubBrowserBridge {
  return {
    command: (sessionName, command, signal) =>
      service.isShowing(sessionName)
        ? service.command(sessionName, command, signal)
        : service.backgroundCommand(sessionName, command, signal),
    execute: (sessionName, templates, signal) => service.execute(sessionName, templates, signal),
  };
}
