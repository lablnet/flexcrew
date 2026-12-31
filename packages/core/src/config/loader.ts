import { getFlexCrewEnv } from './env.js';
import { normalizePermissionMode } from '../services/agent/approvalPolicy.js';
import * as fs from 'fs';
import * as path from 'path';
import dotenv from 'dotenv';
import { DEFAULT_MODEL } from '../agent/constants.js';
import { AgentConfig, EffortLevel } from '../types/core.js';
import { isEffortLevel } from '../services/llm/effort.js';
import { getMcpConfigPath } from '../paths/flexcrewPaths.js';
import { resolveConfigContextWindow } from './modelContext.js';

import { fileURLToPath } from 'url';

/**
 * Walk up from startDir and return the nearest ancestor `.env` file.
 *
 * @param startDir Start directory
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Git diff
 */
export function findNearestEnvFile(startDir: string): string | null {
  let dir = path.resolve(startDir);
  const root = path.parse(dir).root;

  while (true) {
    const candidate = path.join(dir, '.env');
    if (fs.existsSync(candidate)) return candidate;
    if (dir === root) break;
    dir = path.dirname(dir);
  }

  return null;
}

/**
 * Load env files.
 *
 * @param startDirs Start directories
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Primary env file
 */
function loadEnvFiles(startDirs: string[]): string | null {
  const loaded = new Set<string>();
  let primary: string | null = null;

  for (const start of startDirs) {
    const envPath = findNearestEnvFile(start);
    if (!envPath || loaded.has(envPath)) continue;

    // Quiet: dotenv's own line goes to stdout, where scripts expect only the answer.
    dotenv.config({ path: envPath, override: true, quiet: true });
    loaded.add(envPath);
    if (!primary) primary = envPath;
  }

  if (loaded.size === 0) {
    dotenv.config({ quiet: true });
  }

  return primary;
}

export class ConfigManager {
  /**
   * Load agent config from environment variables.
   *
   * @param projectRoot Optional project root
   * @since 0.1.0
   * @author Muhammad Umer Farooq<umer@lablnet.com>
   * @returns Agent config
   */
  static loadFromEnv(projectRoot?: string): AgentConfig {
    const explicitRoot = projectRoot ? path.resolve(projectRoot) : undefined;
    const cwd = process.cwd();

    // Load install/app .env first (API keys), then project-specific .env (overrides).
    const currentDir =
      typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));
    const monorepoRoot = path.resolve(currentDir, '../../../../');
    const isVitest = !!process.env.VITEST;

    let primaryEnv: string | null = null;
    if (isVitest) {
      // In Vitest, only load .env if a temporary test directory specifically created one
      const targetDir = explicitRoot || cwd;
      const nearest = findNearestEnvFile(targetDir);
      if (nearest && !nearest.startsWith(monorepoRoot)) {
        primaryEnv = loadEnvFiles([targetDir]);
      }
    } else {
      const startDirs = explicitRoot && explicitRoot !== cwd ? [cwd, explicitRoot] : [cwd];
      primaryEnv = loadEnvFiles(startDirs);
    }

    // Default project root: explicit pick > directory of discovered .env > cwd
    const resolvedRoot = explicitRoot ?? (primaryEnv ? path.dirname(primaryEnv) : cwd);

    const model =
      getFlexCrewEnv('MODEL') || process.env.MODEL || DEFAULT_MODEL;

    const effortValue = getFlexCrewEnv('EFFORT')?.toLowerCase();
    const effort: EffortLevel | undefined = isEffortLevel(effortValue) ? effortValue : undefined;
    const tempStr = getFlexCrewEnv('TEMPERATURE') || process.env.TEMPERATURE;
    const temperature = tempStr ? parseFloat(tempStr) : 0.2;

    const maxTurnsStr = getFlexCrewEnv('MAX_TURNS');
    const maxBudgetStr = getFlexCrewEnv('MAX_BUDGET_USD');
    const extraDirsStr = getFlexCrewEnv('EXTRA_DIRS');
    const allowedStr = getFlexCrewEnv('ALLOWED_TOOLS');
    const disallowedStr = getFlexCrewEnv('DISALLOWED_TOOLS');

    const contextWindow = resolveConfigContextWindow(model, getFlexCrewEnv('CONTEXT_WINDOW'));

    const autoCompactThresholdStr = getFlexCrewEnv('AUTO_COMPACT_THRESHOLD');
    const autoCompactThreshold = autoCompactThresholdStr
      ? parseFloat(autoCompactThresholdStr)
      : 0.85;

    const maxTokensStr = getFlexCrewEnv('MAX_TOKENS');
    const maxTokens = maxTokensStr ? parseInt(maxTokensStr, 10) : undefined;

    const connectedDirsStr = getFlexCrewEnv('CONNECTED_DIRS');

    return {
      model,
      temperature,
      maxTokens,
      projectRoot: resolvedRoot,
      contextWindow,
      autoApproveEdits: getFlexCrewEnv('AUTO_APPROVE_EDITS')?.toLowerCase() === 'true',
      autoApproveShell: getFlexCrewEnv('AUTO_APPROVE_SHELL')?.toLowerCase() === 'true',
      respectGitignore: getFlexCrewEnv('RESPECT_GITIGNORE')?.toLowerCase() !== 'false',
      maxFileReadLines: 2000,
      stream: getFlexCrewEnv('STREAM')?.toLowerCase() !== 'false',
      showTokenUsage: getFlexCrewEnv('SHOW_TOKEN_USAGE')?.toLowerCase() !== 'false',
      sessionName: getFlexCrewEnv('SESSION_NAME'),
      persistHistory: getFlexCrewEnv('PERSIST_HISTORY')?.toLowerCase() !== 'false', // default to true
      headless: getFlexCrewEnv('HEADLESS')?.toLowerCase() === 'true',
      theme: getFlexCrewEnv('THEME') || 'classic',
      mcpConfigPath: getFlexCrewEnv('MCP_CONFIG') || getMcpConfigPath(resolvedRoot),
      effort,
      maxTurns: maxTurnsStr ? parseInt(maxTurnsStr, 10) : undefined,
      maxBudgetUsd: maxBudgetStr ? parseFloat(maxBudgetStr) : undefined,
      appendSystemPrompt: getFlexCrewEnv('APPEND_SYSTEM_PROMPT'),
      verbose: getFlexCrewEnv('VERBOSE')?.toLowerCase() === 'true',
      extraDirs: extraDirsStr
        ? extraDirsStr
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined,
      allowedTools: allowedStr
        ? allowedStr
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined,
      disallowedTools: disallowedStr
        ? disallowedStr
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined,
      autoCompact: getFlexCrewEnv('AUTO_COMPACT')?.toLowerCase() !== 'false',
      autoCompactThreshold,
      agentMode: ['cowork', 'integration'].includes(getFlexCrewEnv('MODE') ?? '')
        ? 'cowork'
        : 'build',
      permissionMode: normalizePermissionMode(getFlexCrewEnv('PERMISSION_MODE')),
      supervisorEnabled: getFlexCrewEnv('SUPERVISOR') === 'true',
      connectedDirs: connectedDirsStr
        ? connectedDirsStr
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined,
    };
  }
}
