import { z } from 'zod';
import { spawnSync } from 'child_process';
import * as os from 'os';
import { CoreTool } from '../base.js';

const systemInfoSchema = z.object({});

function isCommandAvailable(cmd: string): boolean {
  try {
    const whichCmd = process.platform === 'win32' ? 'where' : 'which';
    const result = spawnSync(whichCmd, [cmd], { stdio: 'ignore' });
    return result.status === 0;
  } catch (e) {
    return false;
  }
}

export class SystemInfoTool extends CoreTool<typeof systemInfoSchema> {
  name = 'system_info';
  description = 'Inspect the host machine system properties, OS info, and check which compilers/interpreters/tools are installed in PATH.';
  schema = systemInfoSchema;

  async _call(): Promise<string> {
    const properties = {
      os_type: os.type(),
      platform: os.platform(),
      release: os.release(),
      architecture: os.arch(),
      total_memory_gb: (os.totalmem() / (1024 ** 3)).toFixed(2),
      free_memory_gb: (os.freemem() / (1024 ** 3)).toFixed(2),
      cpus: `${os.cpus().length} cores (${os.cpus()[0]?.model || 'Unknown'})`
    };

    const commonTools = [
      'node', 'npm', 'pnpm', 'yarn', 'bun',
      'python', 'python3', 'pip', 'pip3', 'poetry',
      'rustc', 'cargo',
      'go',
      'gcc', 'g++', 'clang', 'make', 'cmake',
      'git', 'docker', 'docker-compose',
      'java', 'javac', 'gradle', 'mvn',
      'ruby', 'gem',
      'elixir', 'mix'
    ];

    const availableTools: string[] = [];
    const missingTools: string[] = [];

    for (const tool of commonTools) {
      if (isCommandAvailable(tool)) {
        availableTools.push(tool);
      } else {
        missingTools.push(tool);
      }
    }

    return [
      `--- System Properties ---`,
      `OS: ${properties.os_type} (${properties.platform} ${properties.release})`,
      `Architecture: ${properties.architecture}`,
      `CPU: ${properties.cpus}`,
      `Memory: ${properties.free_memory_gb} GB free / ${properties.total_memory_gb} GB total`,
      ``,
      `--- Available Development Tools ---`,
      availableTools.join(', '),
      ``,
      `--- Unavailable Tools (Not in PATH) ---`,
      missingTools.join(', ')
    ].join('\n');
  }
}
