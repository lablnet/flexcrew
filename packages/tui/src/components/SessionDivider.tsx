import React from 'react';
import { Box, Text } from 'ink';

interface SessionDividerProps {
  rightLabel: string;
}

export const SessionDivider: React.FC<SessionDividerProps> = ({ rightLabel }) => {
  return (
    <Box width="100%" flexDirection="row" justifyContent="space-between">
      <Text dimColor>{'─'.repeat(56)}</Text>
      <Text dimColor>┼</Text>
      <Text dimColor>{rightLabel}</Text>
    </Box>
  );
};