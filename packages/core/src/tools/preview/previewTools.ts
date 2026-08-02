import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { requestApproval } from '../../services/agent/approval.js';
import { currentToolSignal } from '../../services/agent/interrupt.js';
import { untrustedPageContent } from '../../services/agent/untrustedContent.js';
import { PreviewError } from '../../services/preview/DevServerManager.js';
import { LaunchConfigError, readLaunchConfig, resolveLaunchCwd } from '../../services/preview/launchConfig.js';
import { describePreviewPlan } from '../../services/preview/previewPlan.js';
import { getDevServerManager } from '../../services/preview/runtime.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import { remoteRepoAccess, type RepoAccess } from '../../services/review/repoAccess.js';
import { spawnSyncRemote } from '../../services/remote/remoteIo.js';
import { remoteControlDir } from '../../services/remote/controlDir.js';
import { createRemotePreviewTarget } from '../../services/preview/adapters/remotePreviewHost.js';
import type { PreviewTarget } from '../../services/preview/ports.js';
import { PREVIEW_LOGS_DESCRIPTION, PREVIEW_START_DESCRIPTION, PREVIEW_STOP_DESCRIPTION } from '../../prompts/tools/preview/previewTools.js';

export const PREVIEW_TOOL_NAMES = ['preview_start', 'preview_logs', 'preview_stop'] as const;

/** The chat the calling agent belongs to; helper agents have no chat to own a server. */
function owner(tool: string): string {
  const agent = getParentAgentContext()?.agent;
  if (agent?.config.isSubagent) throw new PreviewError(`${tool} is available in primary Code and Cowork sessions only.`);
  return agent ? owningSessionName(agent) : 'default';
}

/** Where this chat's dev servers run: here, or on the machine its folder is on. */
function whereOf(): { access?: RepoAccess; target?: PreviewTarget; machine?: string } {
  const remote = getParentAgentContext()?.agent.config.remote;
  if (!remote) return {};
  const ssh = { controlDir: remoteControlDir() };
  return { access: remoteRepoAccess(spawnSyncRemote(remote.connection, ssh)), target: createRemotePreviewTarget(remote.connection, ssh), machine: remote.connection.name };
}

function failure(error: unknown): string {
  if (error instanceof PreviewError || error instanceof LaunchConfigError) return `[ERROR] ${error.message}`;
  throw error;
}

const startSchema = z.object({ name: z.string().max(64).optional().describe('Configuration name from launch.json; omit to list them') });

export class PreviewStartTool extends CoreTool<typeof startSchema> {
  name = 'preview_start';
  description = PREVIEW_START_DESCRIPTION;
  schema = startSchema;

  async _call(input: z.infer<typeof startSchema>): Promise<string> {
    try {
      const chat = owner(this.name);
      const root = this.workspace.root;
      const { access, target, machine } = whereOf();
      const loaded = readLaunchConfig(root, access);
      if (!loaded) return '[INFO] This project has no .flexcrew/launch.json. Create one (see the tool description), then call preview_start again.';
      const manager = getDevServerManager();
      if (!input.name) {
        const running = new Map(manager.list(chat).filter(preview => preview.running).map(preview => [preview.name.toLowerCase(), preview]));
        return `Dev servers in ${loaded.file}:\n${loaded.configurations.map(config => {
          const live = running.get(config.name.toLowerCase());
          return `- ${config.name}: ${[config.command, ...config.args].join(' ')}${live ? ` (running at ${live.url})` : ''}`;
        }).join('\n')}`;
      }
      const config = loaded.configurations.find(entry => entry.name.toLowerCase() === input.name!.trim().toLowerCase());
      if (!config) return `[ERROR] ${loaded.file} has no configuration named "${input.name}". It has: ${loaded.configurations.map(entry => entry.name).join(', ')}.`;
      const live = manager.running(chat, config.name);
      if (live) return `[OK] "${live.name}" is already running at ${live.url} (port ${live.port}).`;

      const plan = await manager.plan(chat, config, resolveLaunchCwd(root, config.cwd, access), target);
      const [approved, reason] = await requestApproval('shell', describePreviewPlan(plan, loaded.file, machine));
      if (!approved) return `[DENIED BY USER] ${reason || 'Starting the dev server was denied.'}`;
      const info = await manager.start(chat, plan, { signal: currentToolSignal(), target });
      return `[OK] "${info.name}" is running at ${info.url} (port ${info.port}${plan.portChosen ? ', chosen by FlexCrew' : ''}, pid ${info.pid ?? 'unknown'}).\n` +
        'Open the page with web_browser to check it.' +
        (info.autoVerify ? ' After each change you make, reload it, check the console and network for errors and take a screenshot before you report that it works.' : '') +
        ' Stop it with preview_stop when you are done.';
    } catch (error) {
      return failure(error);
    }
  }
}

const nameSchema = z.object({ name: z.string().min(1).max(64).describe('Configuration name that was started') });

export class PreviewLogsTool extends CoreTool<typeof nameSchema> {
  name = 'preview_logs';
  description = PREVIEW_LOGS_DESCRIPTION;
  schema = nameSchema;

  async _call(input: z.infer<typeof nameSchema>): Promise<string> {
    try {
      const { info, output } = getDevServerManager().logs(owner(this.name), input.name.trim());
      return untrustedPageContent(
        `"${info.name}" is ${info.running ? `running at ${info.url}` : 'no longer running'}. Recent output:`,
        output.trim() || '(nothing printed yet)'
      );
    } catch (error) {
      return failure(error);
    }
  }
}

export class PreviewStopTool extends CoreTool<typeof nameSchema> {
  name = 'preview_stop';
  description = PREVIEW_STOP_DESCRIPTION;
  schema = nameSchema;

  async _call(input: z.infer<typeof nameSchema>): Promise<string> {
    try {
      return getDevServerManager().stop(owner(this.name), input.name.trim())
        ? `[OK] Stopped "${input.name.trim()}".`
        : `[INFO] No dev server named "${input.name.trim()}" is running in this chat.`;
    } catch (error) {
      return failure(error);
    }
  }
}
