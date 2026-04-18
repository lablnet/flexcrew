import { z } from 'zod';
import * as path from 'path';
import { CoreTool } from '../base.js';

const readEnvExampleSchema = z.object({
  filename: z.string().optional().describe('Example env filename, defaults to .env.example'),
});

export class ReadEnvExampleTool extends CoreTool<typeof readEnvExampleSchema> {
  name = 'read_env_example';
  description =
    'Read .env.example (or similar) for configuration hints. Never reads .env or secret files.';
  schema = readEnvExampleSchema;

  async _call({ filename = '.env.example' }: z.infer<typeof readEnvExampleSchema>): Promise<string> {
    const base = path.basename(filename);
    if (base === '.env' || base.startsWith('.env.local') || base.includes('secret')) {
      return '[ERROR] Refusing to read secret env files. Only example/template env files are allowed.';
    }

    const allowed = ['.env.example', '.env.sample', '.env.template', 'env.example'];
    if (!allowed.includes(base) && !base.endsWith('.example')) {
      return `[ERROR] Only example env files are allowed (got "${base}").`;
    }

    try {
      const content = this.workspace.readFile(filename);
      if (content.startsWith('[ERROR]')) return content;
      return `\`\`\` ${filename}\n${content}\n\`\`\``;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      return `[ERROR] Failed to read ${filename}: ${msg}`;
    }
  }
}