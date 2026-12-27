import { useState, useCallback, useEffect } from 'react';
import * as fs from 'fs';
import * as path from 'path';
import { CodingAgent } from '@flexcrew/core/agent/CodingAgent.js';
import { AgentConfig } from '@flexcrew/core/types/core.js';
import { applyThemeMarkup } from '../theme.js';
import { extractTextMessageContent } from '@flexcrew/client/utils/messageContent.js';
import { getInputHistoryPath } from '@flexcrew/core/paths/flexcrewPaths.js';

export function buildBlocksFromAgent(config: AgentConfig, agent: CodingAgent): string[] {
  const welcome = applyThemeMarkup(
    `[bold][primary]FlexCrew[/primary][/bold] [dim]•[/dim] LangChain + LangGraph coding agent\n\n` +
    `[bold]Enter[/bold] to send   [dim]•[/dim]   [bold]Option+Enter[/bold] (or Escape+Enter) for new line\n` +
    `[dim]@file.ext[/dim] to attach files   [dim]•[/dim]   [dim]/help[/dim] for commands`,
    config.theme
  );

  const blocks = [welcome + '\n'];
  for (const m of agent.context.state.messages) {
    if (m.getType() === 'human') {
      blocks.push(applyThemeMarkup(`[primary]›[/primary] ${extractTextMessageContent(m.content).trim()}`, config.theme));
    } else if (m.getType() === 'ai') {
      const text = extractTextMessageContent(m.content).trim();
      if (text) blocks.push(applyThemeMarkup(`\n${text}\n`, config.theme));
    }
  }
  return blocks;
}

export function useChatHistory(config: AgentConfig, agent: CodingAgent | null) {
  const [blocks, setBlocks] = useState<string[]>([]);
  const [history, setHistory] = useState<string[]>([]);

  const appendHistory = useCallback((block: string) => {
    setBlocks(prev => [...prev, applyThemeMarkup(block.trimEnd(), config.theme)]);
  }, [config.theme]);

  const updateLastHistoryBlock = useCallback((block: string) => {
    setBlocks(prev => {
      if (prev.length === 0) return [applyThemeMarkup(block.trimEnd(), config.theme)];
      return [...prev.slice(0, -1), applyThemeMarkup(block.trimEnd(), config.theme)];
    });
  }, [config.theme]);

  const collapseOldDiffBlocks = useCallback(() => {
    setBlocks(prev => prev.map(block => {
      if (block.includes('◆ [bold]') && block.includes('▼')) {
        const lines = block.split('\n');
        const headerLine = lines.find(l => l.includes('◆ [bold]')) || '';
        return `\n${headerLine} [dim](collapsed)[/dim]\n`;
      }
      return block;
    }));
  }, []);

  const rebuildHistory = useCallback(() => {
    if (!agent) return;
    setBlocks(buildBlocksFromAgent(config, agent));
  }, [config, agent]);

  useEffect(() => {
    if (!agent) return;
    setBlocks(buildBlocksFromAgent(config, agent));

    const inputHistoryPath = getInputHistoryPath(config.projectRoot);
    if (fs.existsSync(inputHistoryPath)) {
      try {
        const raw = fs.readFileSync(inputHistoryPath, { encoding: 'utf-8' });
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setHistory(parsed);
        }
      } catch {
        // ignore
      }
    }
  }, [agent, config]);

  const persistInputHistory = useCallback((trimmed: string) => {
    setHistory((prev) => {
      const newHistory = [...prev, trimmed];
      const inputHistoryPath = getInputHistoryPath(config.projectRoot);
      try {
        const historyDir = path.dirname(inputHistoryPath);
        if (!fs.existsSync(historyDir)) {
          fs.mkdirSync(historyDir, { recursive: true });
        }
        fs.writeFileSync(inputHistoryPath, JSON.stringify(newHistory.slice(-100), null, 2), { encoding: 'utf-8' });
      } catch {
        // ignore
      }
      return newHistory;
    });
  }, [config.projectRoot]);

  return { blocks, history, appendHistory, updateLastHistoryBlock, collapseOldDiffBlocks, persistInputHistory, rebuildHistory };
}