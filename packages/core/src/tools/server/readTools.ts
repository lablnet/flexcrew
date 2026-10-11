/** The Server tools that only read: overview, logs, processes and files. None of them asks. */
import { z } from 'zod';
import { ServerTool } from './serverTool.js';
import type { ServerShell } from '../../services/server/serverShell.js';
import {
  NO_SYSTEMD_EXIT, logsLine, overviewLine, processesLine, readFileLine, type LogSource,
} from '../../services/server/serverCommands.js';
import { ServerInputError, absolutePath, grepPattern, lineCount, sinceValue, unitName } from '../../services/server/serverInput.js';
import { SECRET_PATH_REFUSAL, isSecretPath, maskSecrets } from '../../services/server/serverSecrets.js';
import { summarizeOverview } from '../../services/server/serverParsers.js';
import {
  SERVER_LOGS_DESCRIPTION, SERVER_OVERVIEW_DESCRIPTION, SERVER_PROCESSES_DESCRIPTION, SERVER_READ_FILE_DESCRIPTION,
} from '../../prompts/tools/server/serverTools.js';

const sudoField = z.boolean().optional().describe('Run as root with sudo -n. Only after a call failed for lack of rights.');

export class ServerOverviewTool extends ServerTool<z.ZodObject<Record<string, never>>> {
  name = 'server_overview';
  description = SERVER_OVERVIEW_DESCRIPTION;
  schema = z.object({});

  protected async work(_input: unknown, shell: ServerShell): Promise<string> {
    const result = await this.run(shell, overviewLine());
    // The line always ends with `true`; only a connection problem leaves it without output.
    if (!result.stdout.trim()) return this.failure(shell, { ...result, code: result.code || 1 }) ?? '[ERROR] The machine returned nothing.';
    return this.fromMachine(shell, 'Overview', summarizeOverview(shell.machine, result.stdout));
  }
}

const logsSchema = z.object({
  service: z.string().optional().describe('systemd service, for example nginx or php8.2-fpm.service'),
  file: z.string().optional().describe('Full path of a log file, for example /var/log/nginx/error.log'),
  lines: z.number().int().optional().describe('How many lines, newest last (default 200, at most 2000)'),
  since: z.string().optional().describe('Services only: "today", "yesterday", "2 hours ago" or "2026-12-01 14:00"'),
  pattern: z.string().optional().describe('Only lines matching this case-insensitive extended regex'),
  sudo: sudoField,
});

export class ServerLogsTool extends ServerTool<typeof logsSchema> {
  name = 'server_logs';
  description = SERVER_LOGS_DESCRIPTION;
  schema = logsSchema;

  protected async work(input: z.infer<typeof logsSchema>, shell: ServerShell): Promise<string> {
    if (!!input.service === !!input.file) throw new ServerInputError('Give either service or file.');
    let source: LogSource;
    if (input.service) {
      source = { unit: unitName(input.service) };
    } else {
      const file = absolutePath(input.file);
      if (isSecretPath(file)) return `[ERROR] ${SECRET_PATH_REFUSAL}`;
      if (input.since) throw new ServerInputError('since works with a service. For a file, use lines and pattern.');
      source = { file };
    }
    const line = logsLine({
      source,
      lines: lineCount(input.lines),
      since: input.since ? sinceValue(input.since) : undefined,
      pattern: input.pattern ? grepPattern(input.pattern) : undefined,
    });
    const result = await this.run(shell, line, input.sudo);
    // grep exits 1 when nothing matched; with a pattern that is an answer, not a failure.
    if (input.pattern && result.code === 1 && !result.stdout.trim() && !result.stderr.trim()) return `No lines matching "${input.pattern}".`;
    if (result.code === NO_SYSTEMD_EXIT) return `[ERROR] ${maskSecrets(result.stderr.trim())} Use run_shell with the machine's own tools instead.`;
    const failed = this.failure(shell, result);
    if (failed && !result.stdout.trim()) return failed;
    const where = 'unit' in source ? `Logs of ${source.unit}` : `Last lines of ${source.file}`;
    const text = result.stdout.trim() || '(no lines)';
    return this.fromMachine(shell, where, text) + (failed ? `\n${failed}` : '');
  }
}

const processesSchema = z.object({
  sort: z.enum(['cpu', 'memory']).optional().describe('Order by cpu (default) or memory'),
  filter: z.string().optional().describe('Only processes whose command line contains this text'),
  limit: z.number().int().optional().describe('How many processes, 1 to 50 (default 15)'),
  ports: z.boolean().optional().describe('Also list listening ports (default true)'),
  sudo: sudoField,
});

export class ServerProcessesTool extends ServerTool<typeof processesSchema> {
  name = 'server_processes';
  description = SERVER_PROCESSES_DESCRIPTION;
  schema = processesSchema;

  protected async work(input: z.infer<typeof processesSchema>, shell: ServerShell): Promise<string> {
    const line = processesLine({
      sort: input.sort ?? 'cpu',
      limit: lineCount(input.limit, 15, 50),
      filter: input.filter ? grepPattern(input.filter) : undefined,
      ports: input.ports ?? true,
    });
    const result = await this.run(shell, line, input.sudo);
    if (!result.stdout.trim()) return this.failure(shell, { ...result, code: result.code || 1 }) ?? '[ERROR] The machine returned nothing.';
    return this.fromMachine(shell, 'Processes', result.stdout.trim());
  }
}

const readSchema = z.object({
  path: z.string().describe('Full path of the file on the machine'),
  sudo: sudoField,
});

export class ServerReadFileTool extends ServerTool<typeof readSchema> {
  name = 'server_read_file';
  description = SERVER_READ_FILE_DESCRIPTION;
  schema = readSchema;

  protected async work(input: z.infer<typeof readSchema>, shell: ServerShell): Promise<string> {
    const file = absolutePath(input.path);
    if (isSecretPath(file)) return `[ERROR] ${SECRET_PATH_REFUSAL}`;
    const real = (await this.realPath(shell, file, input.sudo)) ?? file;
    // A link to a key is as secret as the key.
    if (isSecretPath(real)) return `[ERROR] ${SECRET_PATH_REFUSAL}`;
    const result = await this.run(shell, readFileLine(real), input.sudo);
    const failed = this.failure(shell, result);
    if (failed) return failed;
    if (result.stdout.includes('\u0000')) return `[ERROR] ${real} is a binary file, not text.`;
    const label = real === file ? file : `${file} (a link to ${real})`;
    return this.fromMachine(shell, label, result.stdout || '(empty file)');
  }
}
