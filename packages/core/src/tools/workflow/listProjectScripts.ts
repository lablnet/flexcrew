import { z } from 'zod';
import { CoreTool } from '../base.js';
import { readMakefileTargets, readPackageScripts } from '../../utils/projectRunner.js';

const listProjectScriptsSchema = z.object({});

export class ListProjectScriptsTool extends CoreTool<typeof listProjectScriptsSchema> {
  name = 'list_project_scripts';
  description =
    'List available npm/pnpm/yarn scripts from package.json and Makefile targets. ' +
    'Use before run_project_script to pick the right script name.';
  schema = listProjectScriptsSchema;

  async _call(): Promise<string> {
    const root = this.workspace.root;
    const lines: string[] = [];

    const pkg = readPackageScripts(root);
    if (pkg) {
      lines.push(`Package manager: ${pkg.manager}`);
      const entries = Object.entries(pkg.scripts);
      if (entries.length === 0) {
        lines.push('No package.json scripts defined.');
      } else {
        lines.push('Scripts:');
        for (const [name, cmd] of entries) {
          lines.push(`  ${name}: ${cmd}`);
        }
      }
    }

    const targets = readMakefileTargets(root);
    if (targets.length > 0) {
      lines.push('Makefile targets:');
      for (const t of targets) {
        lines.push(`  ${t}`);
      }
    }

    if (lines.length === 0) {
      return 'No package.json scripts or Makefile targets found in the project root.';
    }

    return lines.join('\n');
  }
}