/**
 * The Server tools that can change the machine: services, packages and files. Every change asks the
 * user first through the sensitive `server_change` approval (machine, exact command, and for a file
 * the difference), and reading actions of the same tools never ask.
 */
import * as path from 'node:path';
import { z } from 'zod';
import { createTwoFilesPatch } from 'diff';
import { ServerTool, machineField } from './serverTool.js';
import type { ServerShell } from '../../services/server/serverShell.js';
import {
  NO_SYSTEMD_EXIT, SERVER_FILE_LIMIT_BYTES, SERVICE_ACTIONS, backupPath, pathKindLine, readFileLine, serviceLine, writeFileLine,
} from '../../services/server/serverCommands.js';
import {
  CHANGING_PACKAGE_ACTIONS, DETECT_PACKAGE_MANAGER_LINE, PACKAGE_ACTIONS, packageCommand, parsePackageManager,
} from '../../services/server/packageManagers.js';
import { ServerInputError, absolutePath, packageName, packageNames, unitName } from '../../services/server/serverInput.js';
import { PROTECTED_WRITE_REFUSAL, isProtectedFromWriting, maskSecrets } from '../../services/server/serverSecrets.js';
import { applyServerEdits } from '../../services/server/serverEdits.js';
import {
  SERVER_PACKAGES_DESCRIPTION, SERVER_SERVICE_DESCRIPTION, SERVER_WRITE_FILE_DESCRIPTION,
} from '../../prompts/tools/server/serverTools.js';

const sudoField = z.boolean().optional().describe('Run as root with sudo -n. Only after a call failed for lack of rights.');

const serviceSchema = z.object({
  machine: machineField,
  action: z.enum(SERVICE_ACTIONS).describe('status reads; the others change the machine and are approved by the user'),
  service: z.string().describe('systemd service, for example nginx'),
  sudo: sudoField,
});

export class ServerServiceTool extends ServerTool<typeof serviceSchema> {
  name = 'server_service';
  description = SERVER_SERVICE_DESCRIPTION;
  schema = serviceSchema;

  protected async work(input: z.infer<typeof serviceSchema>, shell: ServerShell): Promise<string> {
    const unit = unitName(input.service);
    const line = serviceLine(input.action, unit);
    const sudo = input.sudo ?? false;
    if (input.action !== 'status') {
      const refused = await this.approveChange(shell, `${capitalize(input.action)} the service ${unit}`, sudo, { command: `systemctl ${input.action} ${unit}` });
      if (refused) return refused;
    }
    const result = await this.run(shell, line, sudo, { change: input.action !== 'status' });
    if (result.code === NO_SYSTEMD_EXIT) return `[ERROR] ${maskSecrets(result.stderr.trim())} Use run_shell with the machine's own service tool instead.`;
    const output = this.fromMachine(shell, `${unit} after ${input.action}`, result.stdout.trim() || '(no output)');
    if (input.action === 'status') return output;
    const failed = this.failure(shell, result);
    return failed ? `${failed}\n${output}` : `Done: ${input.action} ${unit} on ${shell.machine}.\n${output}`;
  }
}

const packagesSchema = z.object({
  machine: machineField,
  action: z.enum(PACKAGE_ACTIONS).describe('search, installed and updates read; install, remove and upgrade change the machine and are approved by the user'),
  packages: z.array(z.string()).optional().describe('Package names for install, remove and upgrade (upgrade without names upgrades everything)'),
  term: z.string().optional().describe('Search term, or a filter for installed'),
  sudo: sudoField,
});

export class ServerPackagesTool extends ServerTool<typeof packagesSchema> {
  name = 'server_packages';
  description = SERVER_PACKAGES_DESCRIPTION;
  schema = packagesSchema;

  protected async work(input: z.infer<typeof packagesSchema>, shell: ServerShell): Promise<string> {
    const { action } = input;
    const changes = CHANGING_PACKAGE_ACTIONS.has(action);
    const names = action === 'install' || action === 'remove' ? packageNames(input.packages) : input.packages?.length ? packageNames(input.packages) : [];
    if (action === 'search' && !input.term) throw new ServerInputError('search needs a term.');
    const term = input.term ? packageName(input.term) : undefined;

    const detected = await this.run(shell, DETECT_PACKAGE_MANAGER_LINE);
    const manager = parsePackageManager(detected.stdout);
    if (!manager) {
      // The detection line exits 1 when it finds none; anything else is a problem reaching the machine.
      const unreachable = detected.code > 1 ? this.failure(shell, detected) : null;
      return unreachable ?? `[ERROR] No supported package manager (apt, dnf, yum, apk, pacman, zypper) was found on ${shell.machine}.`;
    }
    const line = packageCommand(manager, action, names, term);
    if (!line) return `[ERROR] ${manager} cannot ${action} single packages safely. Upgrade everything (no packages) or install the package again.`;
    const sudo = input.sudo ?? false;
    if (changes) {
      const what = action === 'upgrade' && names.length === 0 ? 'Upgrade every package' : `${capitalize(action)} ${names.join(', ')}`;
      const refused = await this.approveChange(shell, `${what} with ${manager}`, sudo, { command: line });
      if (refused) return refused;
    }
    const result = await this.run(shell, line, sudo, { change: changes });
    const failed = this.failure(shell, result);
    // Install logs are long; the end says whether it worked.
    const output = (changes ? result.stdout.trim().split('\n').slice(-40).join('\n') : result.stdout.trim()) || '(nothing)';
    const body = this.fromMachine(shell, `${manager} ${action}`, output);
    if (failed) return `${failed}\n${body}`;
    return changes ? `Done: ${action} with ${manager} on ${shell.machine}.\n${body}` : body;
  }
}

const writeSchema = z.object({
  machine: machineField,
  path: z.string().describe('Full path of the file on the machine'),
  edits: z.array(z.object({
    find: z.string().describe('Exact text copied from the file; must appear exactly once'),
    replace: z.string().describe('What to put in its place'),
  })).max(20).optional().describe('Changes to the real file. Preferred: [hidden] values stay as they are'),
  content: z.string().optional().describe('The whole new file. Only for a new file, or a short one read in full without [hidden] values'),
  sudo: sudoField,
});

/** The hunks of a unified diff (from the first `@@`, without the file headers), at most `max` lines. */
function diffBody(file: string, before: string, after: string, max = 200): string {
  const all = createTwoFilesPatch(file, file, before, after, 'before', 'after', { context: 3 }).split('\n');
  const lines = all.slice(Math.max(0, all.findIndex(line => line.startsWith('@@'))));
  return (lines.length > max ? [...lines.slice(0, max), `… ${lines.length - max} more lines`] : lines).join('\n').trimEnd();
}

export class ServerWriteFileTool extends ServerTool<typeof writeSchema> {
  name = 'server_write_file';
  description = SERVER_WRITE_FILE_DESCRIPTION;
  schema = writeSchema;

  /** The time a backup is named after; replaced in tests. */
  now: () => Date = () => new Date();

  protected async work(input: z.infer<typeof writeSchema>, shell: ServerShell): Promise<string> {
    const asked = absolutePath(input.path);
    if (isProtectedFromWriting(asked)) return `[ERROR] ${PROTECTED_WRITE_REFUSAL}`;
    if ((input.edits === undefined) === (input.content === undefined)) throw new ServerInputError('Give either edits or content.');
    const sudo = input.sudo ?? false;

    // Follow a link so the real file changes and the link stays a link. A new file is placed by the
    // real path of its folder, so a linked folder cannot lead a write into a protected one.
    const existing = await this.realPath(shell, asked, sudo);
    let file = existing;
    if (!file) {
      const folder = await this.realPath(shell, path.posix.dirname(asked), sudo);
      if (!folder) return '[ERROR] The folder does not exist on the machine.';
      file = path.posix.join(folder, path.posix.basename(asked));
    }
    if (isProtectedFromWriting(file)) return `[ERROR] ${PROTECTED_WRITE_REFUSAL}`;
    const kind = await this.run(shell, pathKindLine(file), sudo);
    const kindFailed = this.failure(shell, kind);
    if (kindFailed) return kindFailed;
    const what = kind.stdout.trim();
    if (what === 'other') return `[ERROR] ${file} is not a regular file.`;

    let before: string | null = null;
    if (what === 'file') {
      const read = await this.run(shell, readFileLine(file), sudo);
      const failed = this.failure(shell, read);
      if (failed) return failed;
      if (read.stdout.includes('\u0000')) return `[ERROR] ${file} is a binary file; it is not changed by this tool.`;
      before = read.stdout;
    }

    let after: string;
    if (input.edits) {
      if (before === null) throw new ServerInputError('There is no file to edit. Give content to create it.');
      after = applyServerEdits(before, input.edits);
    } else {
      after = input.content!;
      // Masked values written back would replace the real secret with the word [hidden].
      if (/\[hidden\]|\[private key hidden\]/.test(after) && before !== null) {
        throw new ServerInputError('The content has [hidden] values from reading the file. Use edits to change only the lines you need, so the real values stay.');
      }
    }
    if (Buffer.byteLength(after, 'utf8') > SERVER_FILE_LIMIT_BYTES) throw new ServerInputError(`The new file would be larger than ${SERVER_FILE_LIMIT_BYTES / 1024} KB.`);
    if (before === after) return `No change: ${file} already has that content.`;

    if (before !== null && !shell.home) return '[ERROR] The home folder on this machine is not known, so no backup of the file can be kept. Nothing was written.';
    const backup = before === null ? null : backupPath(file, this.now(), shell.home!);
    const line = writeFileLine(file, backup);
    // The user sees the real difference; the model only ever sees it masked.
    const diff = diffBody(file, before ?? '', after);
    const via = file === asked ? '' : ` (you asked for ${asked}, which leads there)`;
    const action = before === null ? `Create the file ${file}${via}` : `Change the file ${file}${via}`;
    const refused = await this.approveChange(shell, action, sudo, { extra: `${backup ? `The current file is kept as ${backup}.\n\n` : ''}${diff}` });
    if (refused) return refused;
    const result = await this.run(shell, line, sudo, { input: after, change: true });
    const failed = this.failure(shell, result);
    if (failed) return failed;
    const kept = backup ? ` The previous version is kept at ${backup}; to undo, copy it back.` : '';
    return `[OK] Wrote ${file} on ${shell.machine} (${Buffer.byteLength(after, 'utf8')} bytes).${kept}\n${maskSecrets(diff)}`;
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
