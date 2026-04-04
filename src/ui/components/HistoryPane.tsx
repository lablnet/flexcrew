import React, { useState, useEffect } from 'react';
import { Box, Text } from 'ink';

interface HistoryPaneProps {
  blocks: string[];
}

export const HistoryPane: React.FC<HistoryPaneProps> = ({ blocks }) => {
  const [rows, setRows] = useState(process.stdout.rows || 24);

  useEffect(() => {
    const handleResize = () => {
      setRows(process.stdout.rows || 24);
    };
    process.stdout.on('resize', handleResize);
    return () => {
      process.stdout.off('resize', handleResize);
    };
  }, []);

  // Split all blocks into single lines
  const allLines: string[] = [];
  for (const block of blocks) {
    // split block by newline
    const lines = block.split(/\r?\n/);
    allLines.push(...lines);
  }

  // Calculate viewport height (StatusBar: 1, Divider: 1, Input: 1, Help: 1, safety margins)
  const maxLines = Math.max(5, rows - 5);
  const visibleLines = allLines.slice(-maxLines);

  return (
    <Box flexDirection="column" flexGrow={1} width="100%">
      {visibleLines.map((line, idx) => (
        <Box key={idx} height={1}>
          {parseMarkup(line)}
        </Box>
      ))}
    </Box>
  );
};

// Simple markup parser to support tags like [bold], [cyan], [red], [green], [yellow], [magenta], [blue], [dim]
function parseMarkup(text: string): React.ReactNode {
  const tokenRegex = /(\[\/?(?:bold|cyan|red|green|yellow|magenta|blue|dim|inverse)\])/g;
  const parts = text.split(tokenRegex);
  
  if (parts.length === 1) {
    return <Text>{text}</Text>;
  }

  const elements: React.ReactNode[] = [];
  
  // Style flags
  let bold = false;
  let color: string | undefined = undefined;
  let dim = false;
  let inverse = false;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.startsWith('[') && part.endsWith(']')) {
      const tag = part.slice(1, -1);
      const isClose = tag.startsWith('/');
      const styleName = isClose ? tag.slice(1) : tag;

      switch (styleName) {
        case 'bold':
          bold = !isClose;
          break;
        case 'dim':
          dim = !isClose;
          break;
        case 'inverse':
          inverse = !isClose;
          break;
        case 'cyan':
        case 'red':
        case 'green':
        case 'yellow':
        case 'magenta':
        case 'blue':
          color = isClose ? undefined : styleName;
          break;
      }
    } else if (part) {
      elements.push(
        <Text
          key={i}
          bold={bold}
          dimColor={dim}
          inverse={inverse}
          color={color}
        >
          {part}
        </Text>
      );
    }
  }

  return <>{elements}</>;
}
