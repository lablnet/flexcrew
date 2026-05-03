import * as fs from 'fs';
import * as path from 'path';
import dotenv from 'dotenv';
import { AgentConfig, EffortLevel } from '../types/core.js';
import { effortToTemperature } from './effort.js';
import { getMcpConfigPath } from '../paths/agentbuildPaths.js';
import { resolveConfigContextWindow } from './modelContext.js';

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

    dotenv.config({ path: envPath, override: true });
    loaded.add(envPath);
    if (!primary) primary = envPath;
  }

  if (loaded.size === 0) {
    dotenv.config();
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
    const monorepoRoot = path.resolve(__dirname, '../../../../');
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
      const startDirs = explicitRoot && explicitRoot !== cwd
        ? [cwd, explicitRoot]
        : [cwd];
      primaryEnv = loadEnvFiles(startDirs);
    }

    // Default project root: explicit pick > directory of discovered .env > cwd
    const resolvedRoot = explicitRoot
      ?? (primaryEnv ? path.dirname(primaryEnv) : cwd);

    const model = process.env.AGENTBUILD_MODEL || process.env.MODEL || 'anthropic:claude-3-5-sonnet-20241022';
    
    const effort = (process.env.AGENTBUILD_EFFORT as EffortLevel | undefined);
    const tempStr = process.env.AGENTBUILD_TEMPERATURE || process.env.TEMPERATURE;
    const temperature = effortToTemperature(effort) ?? (tempStr ? parseFloat(tempStr) : 0.2);

    const maxTurnsStr = process.env.AGENTBUILD_MAX_TURNS;
    const maxBudgetStr = process.env.AGENTBUILD_MAX_BUDGET_USD;
    const extraDirsStr = process.env.AGENTBUILD_EXTRA_DIRS;
    const allowedStr = process.env.AGENTBUILD_ALLOWED_TOOLS;
    const disallowedStr = process.env.AGENTBUILD_DISALLOWED_TOOLS;

    const contextWindow = resolveConfigContextWindow(model, process.env.AGENTBUILD_CONTEXT_WINDOW);

    const autoCompactThresholdStr = process.env.AGENTBUILD_AUTO_COMPACT_THRESHOLD;
    const autoCompactThreshold = autoCompactThresholdStr
      ? parseFloat(autoCompactThresholdStr)
      : 0.85;

    const maxTokensStr = process.env.AGENTBUILD_MAX_TOKENS;
    const maxTokens = maxTokensStr ? parseInt(maxTokensStr, 10) : undefined;

    return {
      model,
      temperature,
      maxTokens,
      projectRoot: resolvedRoot,
      contextWindow,
      autoApproveEdits: process.env.AGENTBUILD_AUTO_APPROVE_EDITS?.toLowerCase() === 'true',
      autoApproveShell: process.env.AGENTBUILD_AUTO_APPROVE_SHELL?.toLowerCase() === 'true',
      respectGitignore: process.env.AGENTBUILD_RESPECT_GITIGNORE?.toLowerCase() !== 'false',
      maxFileReadLines: 2000,
      stream: process.env.AGENTBUILD_STREAM?.toLowerCase() !== 'false',
      showTokenUsage: process.env.AGENTBUILD_SHOW_TOKEN_USAGE?.toLowerCase() !== 'false',
      sessionName: process.env.AGENTBUILD_SESSION_NAME,
      persistHistory: process.env.AGENTBUILD_PERSIST_HISTORY?.toLowerCase() !== 'false', // default to true
      headless: process.env.AGENTBUILD_HEADLESS?.toLowerCase() === 'true',
      theme: process.env.AGENTBUILD_THEME || 'classic',
      mcpConfigPath: process.env.AGENTBUILD_MCP_CONFIG || getMcpConfigPath(resolvedRoot),
      effort,
      maxTurns: maxTurnsStr ? parseInt(maxTurnsStr, 10) : undefined,
      maxBudgetUsd: maxBudgetStr ? parseFloat(maxBudgetStr) : undefined,
      appendSystemPrompt: process.env.AGENTBUILD_APPEND_SYSTEM_PROMPT,
      verbose: process.env.AGENTBUILD_VERBOSE?.toLowerCase() === 'true',
      extraDirs: extraDirsStr ? extraDirsStr.split(',').map(s => s.trim()).filter(Boolean) : undefined,
      allowedTools: allowedStr ? allowedStr.split(',').map(s => s.trim()).filter(Boolean) : undefined,
      disallowedTools: disallowedStr ? disallowedStr.split(',').map(s => s.trim()).filter(Boolean) : undefined,
      autoCompact: process.env.AGENTBUILD_AUTO_COMPACT?.toLowerCase() !== 'false',
      autoCompactThreshold,
      agentMode: (process.env.AGENTBUILD_MODE === 'cowork' ? 'cowork' : 'build') as 'build' | 'cowork',
      permissionMode: process.env.AGENTBUILD_PERMISSION_MODE === 'act' ? 'act' : 'ask',
      supervisorEnabled: process.env.AGENTBUILD_SUPERVISOR === 'true',
      connectedDirs: process.env.AGENTBUILD_CONNECTED_DIRS
        ? process.env.AGENTBUILD_CONNECTED_DIRS.split(',').map((s) => s.trim()).filter(Boolean)
        : undefined,
    };
  }
}
