import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';

interface ApprovalPromptProps {
  command: string;
  onConfirm: (approved: boolean) => void;
}

export const ApprovalPrompt: React.FC<ApprovalPromptProps> = ({ command, onConfirm }) => {
  const [selected, setSelected] = useState<'approve' | 'deny'>('approve');

  useInput((input, key) => {
    if (key.leftArrow || key.upArrow) {
      setSelected('approve');
    } else if (key.rightArrow || key.downArrow) {
      setSelected('deny');
    } else if (key.return) {
      onConfirm(selected === 'approve');
    }
  });

  return (
    <Box 
      flexDirection="column" 
      borderStyle="single" 
      borderColor="yellow"
      padding={1}
      width="100%"
    >
      <Text color="yellow" bold>⚠ Shell Command Approval Required</Text>
      <Box marginTop={1} marginBottom={1}>
        <Text>Command the agent wants to run:</Text>
      </Box>
      <Box paddingLeft={2} marginBottom={1}>
        <Text color="cyan" bold>{command}</Text>
      </Box>
      <Box flexDirection="row" justifyContent="flex-start" marginBottom={1}>
        <Box marginRight={4}>
          <Text 
            color={selected === 'approve' ? 'green' : 'gray'} 
            bold={selected === 'approve'}
          >
            {selected === 'approve' ? '● Approve' : '○ Approve'}
          </Text>
        </Box>
        <Box>
          <Text 
            color={selected === 'deny' ? 'red' : 'gray'} 
            bold={selected === 'deny'}
          >
            {selected === 'deny' ? '● Deny' : '○ Deny'}
          </Text>
        </Box>
      </Box>
      <Text dimColor>Use ←/→ (or ↑/↓) arrow keys to select, press Enter to confirm.</Text>
    </Box>
  );
};
