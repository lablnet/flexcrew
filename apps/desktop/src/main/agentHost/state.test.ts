import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ChatMessage } from '../../shared/types.js';
import { extractContextFiles } from './state.js';

function msg(partial: Partial<ChatMessage>): ChatMessage {
  return { id: 'm1', role: 'tool', kind: 'output', content: '', timestamp: 0, ...partial };
}

describe('extractContextFiles', () => {
  it('ignores tool output labels like "Remote machines" and remote paths outside the workspace', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-ctx-'));
    try {
      const localFile = path.join(root, 'app.ts');
      fs.writeFileSync(localFile, 'export const ok = true;\n');

      const messages: ChatMessage[] = [
        msg({ kind: 'output', meta: 'Remote machines', content: 'Saved machines:\n- pakjuris server (root@148.135.86.216)' }),
        msg({ kind: 'output', meta: 'Server logs', content: 'Checked /var/log/auth.log and /etc/nginx/nginx.conf' }),
        msg({ kind: 'diff', meta: '/etc/nginx/nginx.conf', content: '[FILE_CHANGE]\nAction: Edit\nFile: /etc/nginx/nginx.conf\nMachine: pakjuris server\n--- a\n+++ b\n[/FILE_CHANGE]' }),
        msg({ role: 'assistant', kind: 'markdown', content: 'Updated app.ts and checked missing.ts' }),
      ];

      expect(extractContextFiles(messages, [root])).toEqual([
        { name: 'app.ts', path: localFile, type: 'ts' },
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
