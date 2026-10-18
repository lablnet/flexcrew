/**
 * `server_watch_logs`: the agent's side of log watches (`services/server/logWatch/`). It lists, adds
 * and removes the watches of this chat's machine. The checks themselves run in the host on a timer.
 */
import { z } from 'zod';
import { ServerTool, machineField } from './serverTool.js';
import type { ServerShell, ServerShellResolver } from '../../services/server/serverShell.js';
import { ServerInputError } from '../../services/server/serverInput.js';
import { LOG_WATCH_LIMITS, isWatchId, newLogWatch, sourceLabel, type LogWatch } from '../../services/server/logWatch/watchRules.js';
import { readCheck, watchCheckLine } from '../../services/server/logWatch/watchCheck.js';
import { defaultLogWatchStore, newWatchId, type LogWatchStore } from '../../services/server/logWatch/watchStore.js';
import { SERVER_WATCH_LOGS_DESCRIPTION } from '../../prompts/tools/server/serverTools.js';

const schema = z.object({
  machine: machineField,
  action: z.enum(['list', 'add', 'remove']),
  service: z.string().optional().describe('add: the systemd service to watch'),
  file: z.string().optional().describe('add: the full path of the log file to watch'),
  phrases: z.array(z.string()).optional().describe('add: plain-text phrases, matched without case'),
  every_minutes: z.number().int().optional().describe(`add: how often to check, ${LOG_WATCH_LIMITS.minMinutes} to ${LOG_WATCH_LIMITS.maxMinutes} minutes (default 15)`),
  id: z.string().optional().describe('remove: the watch id from list'),
  sudo: z.boolean().optional().describe('add: read the log as root with sudo -n, when reading it failed for lack of rights'),
});

function describeWatch(watch: LogWatch): string {
  const state = watch.enabled ? `every ${watch.everyMinutes} min` : 'paused';
  const last = watch.lastError ? `, last check failed: ${watch.lastError}` : watch.lastCheckedAt ? `, last checked ${watch.lastCheckedAt}` : '';
  return `${watch.id}: ${sourceLabel(watch.source)} for ${watch.phrases.map(p => `"${p}"`).join(', ')}, ${state}${last}`;
}

export class ServerWatchLogsTool extends ServerTool<typeof schema> {
  name = 'server_watch_logs';
  description = SERVER_WATCH_LOGS_DESCRIPTION;
  schema = schema;

  constructor(shellFor?: ServerShellResolver, private readonly store: () => LogWatchStore = defaultLogWatchStore, private readonly now: () => Date = () => new Date()) {
    super(shellFor);
  }

  protected async work(input: z.infer<typeof schema>, shell: ServerShell): Promise<string> {
    const store = this.store();
    const { watches, alerts } = store.read();
    const mine = watches.filter(watch => watch.machineId === shell.machineId);

    if (input.action === 'list') {
      if (!mine.length) return `No log watches on ${shell.machine}.`;
      const ids = new Set(mine.map(watch => watch.id));
      const recent = alerts.filter(alert => ids.has(alert.watchId) && !alert.dismissed).slice(-5);
      const list = [`Log watches on ${shell.machine}:`, ...mine.map(describeWatch)].join('\n');
      if (!recent.length) return list;
      const alertText = recent.flatMap(alert => [`${alert.at} ${alert.source}: ${alert.matches} matching line(s)`, ...alert.lines.slice(0, 3).map(line => `  ${line}`)]).join('\n');
      return `${list}\n\n${this.fromMachine(shell, 'Recent alerts', alertText)}`;
    }

    if (input.action === 'remove') {
      if (!isWatchId(input.id) || !mine.some(watch => watch.id === input.id)) throw new ServerInputError(`There is no watch ${input.id ?? ''} on ${shell.machine}. Use list to see the ids.`);
      const watch = mine.find(entry => entry.id === input.id)!;
      const refused = await this.approveChange(shell, `Stop the log watch on ${sourceLabel(watch.source)}`, false, { extra: 'FlexCrew stops checking; nothing runs on the machine.' });
      if (refused) return refused;
      store.remove(watch.id);
      return `Removed the watch on ${sourceLabel(watch.source)}. Its alerts are gone too.`;
    }

    const watch = newLogWatch(
      { service: input.service, file: input.file, phrases: input.phrases, everyMinutes: input.every_minutes, sudo: input.sudo },
      { id: shell.machineId, name: shell.machine },
      newWatchId(),
      this.now(),
    );
    // A file is watched at its real path, checked like a read: a link can never lead a watch to a secret.
    if ('file' in watch.source) watch.source = { file: await this.readablePath(shell, watch.source.file, watch.sudo) };
    if (watches.length >= LOG_WATCH_LIMITS.watches) throw new ServerInputError(`There are already ${LOG_WATCH_LIMITS.watches} log watches. Remove one first.`);
    if (mine.some(other => JSON.stringify(other.source) === JSON.stringify(watch.source) && other.phrases.join('\n') === watch.phrases.join('\n'))) {
      throw new ServerInputError('The same watch already exists on this machine. Use list to see it.');
    }
    // The first check runs now: it proves the log can be read and marks where watching starts.
    const line = watchCheckLine(watch);
    const what = `Watch ${sourceLabel(watch.source)} every ${watch.everyMinutes} minutes for ${watch.phrases.map(p => `"${p}"`).join(', ')}. Each check only reads new log lines`;
    const refused = await this.approveChange(shell, what, watch.sudo);
    if (refused) return refused;
    const result = await this.run(shell, line, watch.sudo);
    const failed = this.failure(shell, result);
    if (failed) return `${failed}\nThe watch was not added.`;
    const reading = readCheck(watch, result.stdout);
    if (!reading) return '[ERROR] The machine answered in a form FlexCrew could not read. The watch was not added.';
    store.add({ ...watch, ...(reading.cursor ? { cursor: reading.cursor } : {}), lastCheckedAt: this.now().toISOString() });
    return `Added ${watch.id}: FlexCrew checks ${sourceLabel(watch.source)} on ${shell.machine} every ${watch.everyMinutes} minutes while the app is open, and shows an alert when a new line contains ${watch.phrases.map(p => `"${p}"`).join(' or ')}.`;
  }
}
