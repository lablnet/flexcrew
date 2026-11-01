import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import type { WorkspaceService } from '../../workspaces/service/workspaceService.js';
import type { AgentTool } from './agentLoop.js';

/** Cap tool output so one huge file or log cannot flood the model's context. */
const MAX_TOOL_OUTPUT = 20_000;
const clip = (text: string): string => (text.length > MAX_TOOL_OUTPUT ? `${text.slice(0, MAX_TOOL_OUTPUT)}\n…[truncated ${text.length - MAX_TOOL_OUTPUT} characters]` : text);

/**
 * Tools that act on one workspace on behalf of one user. The user and workspace are fixed here, in
 * server code; the model can only choose paths and contents, never whose files it touches.
 */
export function buildWorkspaceTools(workspaces: WorkspaceService, userId: string, workspaceId: string, sandboxEnabled: boolean): AgentTool[] {
  const tools: AgentTool[] = [
    {
      tool: tool(async () => {
        const { files } = await workspaces.listFiles(userId, workspaceId);
        return files.length ? files.map((file) => `${file.path} (${file.size} bytes)`).join('\n') : '(the workspace is empty)';
      }, { name: 'list_files', description: 'List every file in the workspace.', schema: z.object({}) }),
      describe: () => 'List files',
    },
    {
      tool: tool(async ({ path }) => clip((await workspaces.readFile(userId, workspaceId, path)).content), {
        name: 'read_file', description: 'Read a text file from the workspace.', schema: z.object({ path: z.string().describe('Path relative to the workspace root') }),
      }),
      describe: (input) => `Read ${String(input.path)}`,
    },
    {
      tool: tool(async ({ path, content }) => {
        const saved = await workspaces.writeFile(userId, workspaceId, path, content);
        return `[OK] Wrote ${saved.path} (${saved.size} bytes)`;
      }, {
        name: 'write_file', description: 'Create or overwrite a text file in the workspace.',
        schema: z.object({ path: z.string().describe('Path relative to the workspace root'), content: z.string().describe('Full file contents') }),
      }),
      describe: (input) => `Write ${String(input.path)}`,
      approval: (input) => `Write ${String(input.path)} (${String(input.content ?? '').length} characters)\n\n${String(input.content ?? '').slice(0, 2000)}`,
    },
    {
      tool: tool(async ({ path }) => {
        await workspaces.deleteFile(userId, workspaceId, path);
        return `[OK] Deleted ${path}`;
      }, { name: 'delete_file', description: 'Delete a file from the workspace.', schema: z.object({ path: z.string() }) }),
      describe: (input) => `Delete ${String(input.path)}`,
      approval: (input) => `Delete ${String(input.path)}`,
    },
  ];

  if (sandboxEnabled) {
    tools.push({
      tool: tool(async ({ command }) => {
        const result = await workspaces.exec(userId, workspaceId, command);
        const lines = [`Exit: ${result.timedOut ? 'timed out' : result.exitCode}`];
        if (result.stdout) lines.push(`stdout:\n${result.stdout}`);
        if (result.stderr) lines.push(`stderr:\n${result.stderr}`);
        if (result.changed.length) lines.push(`Changed files: ${result.changed.join(', ')}`);
        if (result.removed.length) lines.push(`Removed files: ${result.removed.join(', ')}`);
        if (result.truncated) lines.push('(output truncated)');
        return clip(lines.join('\n'));
      }, {
        name: 'run_command',
        description: 'Run a shell command (POSIX sh, no network) inside an isolated container with the workspace as the working directory.',
        schema: z.object({ command: z.string() }),
      }),
      describe: (input) => `Run: ${String(input.command).slice(0, 80)}`,
      approval: (input) => `Run in the sandbox (no network):\n${String(input.command)}`,
    });
  }
  return tools;
}
