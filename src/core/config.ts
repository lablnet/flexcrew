import * as fs from 'fs';
import * as path from 'path';
import dotenv from 'dotenv';

export interface AgentConfig {
  model: string;
  temperature: number;
  maxTokens?: number;
  projectRoot: string;
  contextWindow: number;
  autoApproveEdits: boolean;
  autoApproveShell: boolean;
  respectGitignore: boolean;
  maxFileReadLines: number;
  stream: boolean;
  showTokenUsage: boolean;
  sessionName?: string;
  persistHistory: boolean;
}

export class ConfigManager {
  static loadFromEnv(projectRoot?: string): AgentConfig {
    // Determine project root
    const resolvedRoot = projectRoot 
      ? path.resolve(projectRoot) 
      : process.cwd();

    // Try to load .env from project root
    const envPath = path.join(resolvedRoot, '.env');
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    } else {
      dotenv.config(); // fallback to default dotenv
    }

    const model = process.env.AGENTBUILD_MODEL || process.env.MODEL || 'anthropic:claude-3-5-sonnet-20241022';
    
    const tempStr = process.env.AGENTBUILD_TEMPERATURE || process.env.TEMPERATURE;
    const temperature = tempStr ? parseFloat(tempStr) : 0.2;

    const ctxStr = process.env.AGENTBUILD_CONTEXT_WINDOW;
    const contextWindow = ctxStr ? parseInt(ctxStr, 10) : 128000;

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
      persistHistory: process.env.AGENTBUILD_PERSIST_HISTORY?.toLowerCase() === 'true',
    };
  }
}
