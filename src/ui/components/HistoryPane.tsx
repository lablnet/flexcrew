import React, { useEffect, useMemo } from 'react';
import { Box, Text, useStdout } from 'ink';
import { HistoryPaneProps } from '../../types/ui.js';
import { flattenBlocksToRows } from '../utils/terminalText.js';
import { useHistoryScroll } from '../hooks/useHistoryScroll.js';

/** Rows used by status bar, divider, input, help, and padding outside the history viewport. */
export const HISTORY_CHROME_ROWS = 7;

export const HistoryPane: React.FC<HistoryPaneProps> = ({ blocks }) => {
  const { stdout } = useStdout();
  const rows = stdout?.rows || process.stdout.rows || 24;
  const columns = stdout?.columns || process.stdout.columns || 80;
  const contentWidth = Math.max(20, columns - 2);

  const viewportHeight = Math.max(3, rows - HISTORY_CHROME_ROWS);

  const allLines = useMemo(
    () => flattenBlocksToRows(blocks, contentWidth),
    [blocks, contentWidth]
  );

  const { clampedOffset, maxScroll, markContentVersion } = useHistoryScroll({
    lineCount: allLines.length,
    viewportHeight,
  });

  useEffect(() => {
    markContentVersion(blocks.map((b) => b.length).join(':'));
  }, [blocks, markContentVersion]);

  const showTopBanner = clampedOffset > 0;
  const showBottomHint = maxScroll > 0 && clampedOffset === 0;
  const contentHeight = viewportHeight - (showTopBanner ? 1 : 0) - (showBottomHint ? 1 : 0);

  const startIdx = Math.max(0, allLines.length - contentHeight - clampedOffset);
  const visibleLines = allLines.slice(startIdx, startIdx + contentHeight);
  const paddedLines =
    visibleLines.length < contentHeight
      ? [...Array(contentHeight - visibleLines.length).fill(''), ...visibleLines]
      : visibleLines;

  return (
    <Box flexDirection="column" height={viewportHeight} width="100%" overflow="hidden">
      {showTopBanner && (
        <Box height={1} backgroundColor="#2d2d00" paddingX={1} overflow="hidden">
          <Text color="yellow" bold wrap="truncate">
            ▲ {clampedOffset} above — wheel / PgDn / ] / Ctrl+↓ for bottom
          </Text>
        </Box>
      )}

      <Box flexDirection="column" height={contentHeight} overflow="hidden">
        {paddedLines.map((line, idx) => (
          <Box key={`${startIdx}-${idx}`} height={1} overflow="hidden">
            {line ? parseMarkup(line) : <Text> </Text>}
          </Box>
        ))}
      </Box>

      {showBottomHint && (
        <Box height={1} paddingX={1} overflow="hidden">
          <Text dimColor wrap="truncate">
            ↑ {maxScroll} more lines — wheel / ↑↓ / PgUp [ scroll up
          </Text>
        </Box>
      )}
    </Box>
  );
};

function parseMarkup(text: string): React.ReactNode {
  const tokenRegex = /(\[\/?(?:bold|cyan|red|green|yellow|magenta|blue|dim|inverse)\])/g;
  const parts = text.split(tokenRegex);

  if (parts.length === 1) {
    return <Text wrap="truncate">{text}</Text>;
  }

  const elements: React.ReactNode[] = [];
  let bold = false;
  let color: string | undefined;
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
        <Text key={i} bold={bold} dimColor={dim} inverse={inverse} color={color} wrap="truncate">
          {part}
        </Text>
      );
    }
  }

  return <>{elements}</>;
}