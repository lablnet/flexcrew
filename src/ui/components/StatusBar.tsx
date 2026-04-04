import React, { useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import { execSync } from 'child_process';
import * as path from 'path';

interface StatusBarProps {
  workspaceRoot: string;
  modelName: string;
  tokenUsage: [number, number, number]; // [used, total, percent]
}

export const StatusBar: React.FC<StatusBarProps> = ({
  workspaceRoot,
  modelName,
  tokenUsage
}) => {
  const [branch, setBranch] = useState('');
  const [used, total, pct] = tokenUsage;

  useEffect(() => {
    try {
      const b = execSync('git branch --show-current', {
        cwd: workspaceRoot,
        stdio: ['ignore', 'pipe', 'ignore'],
        encoding: 'utf-8'
      }).trim();
      setBranch(b);
    } catch (e) {
      setBranch('');
    }
  }, [workspaceRoot]);

  // Format path (e.g. replace /Users/lablnet with ~)
  const formatPath = (p: string) => {
    const home = process.env.HOME || '';
    if (home && p.startsWith(home)) {
      return '~' + p.substring(home.length);
    }
    return path.basename(p);
  };

  const formatTokens = (n: number) => {
    if (n >= 1000000) {
      return `${(n / 1000000).toFixed(1)}M`.replace('.0M', 'M');
    }
    if (n >= 1000) {
      return `${(n / 1000).toFixed(1)}K`.replace('.0K', 'K');
    }
    return String(n);
  };

  let tokenColor = 'green';
  if (pct >= 85) {
    tokenColor = 'red';
  } else if (pct >= 55) {
    tokenColor = 'yellow';
  }

  // Model name cap
  let displayModel = modelName;
  if (displayModel.length > 20) {
    displayModel = displayModel.substring(0, 17) + '...';
  }

  return (
    <Box 
      flexDirection="row" 
      justifyContent="space-between" 
      width="100%" 
      paddingX={1}
      backgroundColor="#242424"
    >
      <Box flexDirection="row">
        <Text color="blue" bold>⚡ </Text>
        {branch && (
          <Box marginRight={2}>
            <Text color="cyan" bold>⎇ {branch}</Text>
          </Box>
        )}
        <Text color="gray">{formatPath(workspaceRoot)}</Text>
      </Box>
      <Box flexDirection="row">
        <Text color="magenta">{displayModel}</Text>
        <Text color="gray"> │ </Text>
        <Text color={tokenColor}>
          {formatTokens(used)} / {formatTokens(total)} ({pct.toFixed(1)}%)
        </Text>
      </Box>
    </Box>
  );
};
