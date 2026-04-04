import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import { ApprovalChoice } from '../../tools/approval.js';

interface ApprovalPromptProps {
  command: string;
  type?: string;
  onConfirm: (choice: ApprovalChoice) => void;
}

const CHOICES: ApprovalChoice[] = ['once', 'always', 'deny'];

export const ApprovalPrompt: React.FC<ApprovalPromptProps> = ({ command, type = 'Shell Command', onConfirm }) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selected = CHOICES[selectedIndex];

  useInput((input, key) => {
    if (key.leftArrow || key.upArrow) {
      setSelectedIndex(prev => (prev - 1 + CHOICES.length) % CHOICES.length);
    } else if (key.rightArrow || key.downArrow) {
      setSelectedIndex(prev => (prev + 1) % CHOICES.length);
    } else if (key.return) {
      onConfirm(selected);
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
      <Text color="yellow" bold>⚠ {type} Approval Required</Text>
      <Box marginTop={1} marginBottom={1}>
        <Text>Action requested by agent:</Text>
      </Box>
      <Box paddingLeft={2} marginBottom={1}>
        <Text color="cyan" bold>{command}</Text>
      </Box>
      <Box flexDirection="row" justifyContent="flex-start" marginBottom={1}>
        <Box marginRight={4}>
          <Text 
            color={selected === 'once' ? 'green' : 'gray'} 
            bold={selected === 'once'}
          >
            {selected === 'once' ? '● Approve' : '○ Approve'}
          </Text>
        </Box>
        <Box marginRight={4}>
          <Text 
            color={selected === 'always' ? 'green' : 'gray'} 
            bold={selected === 'always'}
          >
            {selected === 'always' ? '● Approve & Don\'t Ask Again' : '○ Approve & Don\'t Ask Again'}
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
