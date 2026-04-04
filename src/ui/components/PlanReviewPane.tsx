import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';

interface PlanReviewPaneProps {
  planText: string;
  onApprove: () => void;
  onComment: (comment: string) => void;
  onQuit: () => void;
}

export const PlanReviewPane: React.FC<PlanReviewPaneProps> = ({
  planText,
  onApprove,
  onComment,
  onQuit
}) => {
  const [commenting, setCommenting] = useState(false);
  const [commentVal, setCommentVal] = useState('');

  // Handle keys
  useInput((input, key) => {
    if (commenting) {
      if (key.return) {
        onComment(commentVal);
        setCommenting(false);
        setCommentVal('');
      } else if (key.escape) {
        setCommenting(false);
      } else if (key.backspace) {
        setCommentVal(prev => prev.slice(0, -1));
      } else if (input && input.length === 1 && !key.ctrl && !key.meta) {
        setCommentVal(prev => prev + input);
      }
      return;
    }

    if (input === 'a' || input === 'A') {
      onApprove();
    } else if (input === 'c' || input === 'C') {
      setCommenting(true);
    } else if (input === 'q' || input === 'Q') {
      onQuit();
    }
  });

  const lines = planText.split(/\r?\n/);

  return (
    <Box 
      flexDirection="column" 
      borderStyle="single" 
      borderColor="magenta"
      padding={1}
      width="100%"
    >
      <Box justifyContent="center" marginBottom={1}>
        <Text color="magenta" bold>─ Plan Mode Review (plan.md) ─</Text>
      </Box>

      {/* Render plan lines with line numbers */}
      <Box flexDirection="column" marginBottom={1}>
        {lines.map((line, idx) => {
          const lineNo = (idx + 1).toString().padEnd(3);
          return (
            <Box key={idx} paddingLeft={1}>
              <Text dimColor>{lineNo} </Text>
              <Text>{line}</Text>
            </Box>
          );
        })}
      </Box>

      {commenting ? (
        <Box flexDirection="column" borderStyle="round" borderColor="yellow" padding={1}>
          <Text color="yellow">Enter your comment / adjustments below:</Text>
          <Box flexDirection="row" marginTop={1}>
            <Text color="cyan">Comment: </Text>
            <Text>{commentVal}</Text>
            <Text backgroundColor="white" color="black"> </Text>
          </Box>
          <Text dimColor>Press Enter to submit comment, Escape to cancel.</Text>
        </Box>
      ) : (
        <Box flexDirection="row" justifyContent="flex-end" marginTop={1}>
          <Box marginRight={3}>
            <Text color="green" bold>[a] pprove</Text>
          </Box>
          <Box marginRight={3}>
            <Text color="yellow" bold>[c] omment</Text>
          </Box>
          <Box>
            <Text color="red" bold>[q] uit plan</Text>
          </Box>
        </Box>
      )}
    </Box>
  );
};
