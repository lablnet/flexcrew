import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import { searchSymbol } from '../../utils/codeIntel.js';

const renameSymbolSchema = z.object({
  old_name: z.string().describe('Current symbol name'),
  new_name: z.string().describe('New symbol name'),
  glob: z.string().optional().describe('Optional glob filter, defaults to *'),
});

export class RenameSymbolTool extends CoreTool<typeof renameSymbolSchema> {
  name = 'rename_symbol';
  description =
    'Rename a symbol across the project using word-boundary search and replace. ' +
    'Review matches with find_references first for large refactors.';
  schema = renameSymbolSchema;

  async _call({
    old_name,
    new_name,
    glob = '*',
  }: z.infer<typeof renameSymbolSchema>): Promise<string> {
    const matches = await searchSymbol(this.workspace.root, old_name, glob, 500);
    if (matches.length === 0) {
      return `No occurrences of "${old_name}" found.`;
    }

    const files = [...new Set(matches.map((m) => m.path))];
    const [approved, message] = await requestApproval(
      'file_edit',
      `Rename "${old_name}" → "${new_name}" in ${files.length} file(s)`,
    );
    if (!approved) {
      return `[DENIED BY USER] ${message || 'Rename was denied.'}`;
    }

    let total = 0;
    const changedFiles: string[] = [];
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
    const re = new RegExp(`\\b${old_name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');

    for (const rel of files) {
      const content = this.workspace.readFile(rel);
      if (content.startsWith('[ERROR]')) continue;
      const matches = content.match(re);
      if (!matches?.length) continue;
      const updated = content.replace(re, new_name);
      const writeResult = this.workspace.writeFile(rel, updated);
      if (!writeResult.startsWith('[ERROR]')) {
        total += matches.length;
        changedFiles.push(rel);
      }
    }

    return `[OK] Renamed "${old_name}" → "${new_name}" in ${changedFiles.length} file(s), ${total} replacement(s).\n${changedFiles.join('\n')}`;
  }
}