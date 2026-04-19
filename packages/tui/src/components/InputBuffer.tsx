import React, { useState, useEffect, useCallback } from 'react';
import { Box, Text, useInput, usePaste } from 'ink';
import { InputBufferProps } from '../types/index.js';
import { insertTextAtCursor, sanitizePastedText } from '../utils/pasteText.js';

export const InputBuffer: React.FC<InputBufferProps> = ({
  onSubmit,
  onShortcut,
  onInterrupt,
  history,
  isDisabled = false,
}) => {
  const [value, setValue] = useState('');
  const [cursorPosition, setCursorPosition] = useState(0);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [tempInput, setTempInput] = useState('');
  const [isEscapePressed, setIsEscapePressed] = useState(false);

  const insertText = useCallback(
    (raw: string) => {
      const text = sanitizePastedText(raw);
      if (!text) return;
      const next = insertTextAtCursor(value, cursorPosition, text);
      setValue(next.value);
      setCursorPosition(next.cursorPosition);
      setHistoryIndex(-1);
    },
    [value, cursorPosition]
  );

  usePaste(
    (text) => {
      if (isDisabled) return;
      insertText(text);
    },
    { isActive: !isDisabled }
  );

  // Reset escape press state after a short delay
  useEffect(() => {
    if (isEscapePressed) {
      const timer = setTimeout(() => setIsEscapePressed(false), 300);
      return () => clearTimeout(timer);
    }
  }, [isEscapePressed]);

  useInput((input, key) => {
    if (isDisabled) return;

    // Ignore mouse sequences
    if (
      input.startsWith('\x1b[<') ||
      input.startsWith('\x1b[M') ||
      input.startsWith('[<') ||
      input.startsWith('[M')
    ) {
      return;
    }

    // Handle Ctrl+C (Interrupt/Exit)
    if (key.ctrl && input === 'c') {
      process.exit(0);
    }

    // Handle Ctrl+L (Attach/Load shortcut)
    if (key.ctrl && input === 'l') {
      onShortcut('load');
      return;
    }

    // Handle Ctrl+K (Help shortcut)
    if (key.ctrl && input === 'k') {
      onShortcut('help');
      return;
    }

    // Esc interrupts agent when processing
    if (isDisabled && (key.escape || input === '\u001b')) {
      onInterrupt?.();
      return;
    }

    // Handle escape key (newline modifier when idle)
    if (key.escape || input === '\u001b') {
      setIsEscapePressed(true);
      return;
    }

    // Handle Enter
    if (key.return) {
      // Check for Alt+Enter or Escape+Enter (insert newline)
      if (key.meta || isEscapePressed) {
        const left = value.slice(0, cursorPosition);
        const right = value.slice(cursorPosition);
        setValue(left + '\n' + right);
        setCursorPosition(cursorPosition + 1);
        setIsEscapePressed(false);
      } else {
        const trimmed = value.trim();
        if (trimmed) {
          onSubmit(trimmed);
          setValue('');
          setCursorPosition(0);
          setHistoryIndex(-1);
          setTempInput('');
        }
      }
      return;
    }

    // Handle backspace
    if (key.backspace) {
      if (cursorPosition > 0) {
        const left = value.slice(0, cursorPosition - 1);
        const right = value.slice(cursorPosition);
        setValue(left + right);
        setCursorPosition(cursorPosition - 1);
      }
      return;
    }

    // Handle delete
    if (key.delete) {
      if (cursorPosition < value.length) {
        const left = value.slice(0, cursorPosition);
        const right = value.slice(cursorPosition + 1);
        setValue(left + right);
      }
      return;
    }

    // Handle left arrow
    if (key.leftArrow) {
      setCursorPosition(Math.max(0, cursorPosition - 1));
      return;
    }

    // Handle right arrow
    if (key.rightArrow) {
      setCursorPosition(Math.min(value.length, cursorPosition + 1));
      return;
    }

    // Handle up arrow (history navigation). When the prompt is empty, leave arrows for history-pane scroll.
    if (key.upArrow) {
      if (history.length === 0 || (historyIndex === -1 && value.length === 0)) return;

      const newIndex = historyIndex === -1 ? history.length - 1 : Math.max(0, historyIndex - 1);
      if (historyIndex === -1) {
        setTempInput(value);
      }

      setValue(history[newIndex]);
      setCursorPosition(history[newIndex].length);
      setHistoryIndex(newIndex);
      return;
    }

    // Handle down arrow (history navigation). When the prompt is empty, leave arrows for history-pane scroll.
    if (key.downArrow) {
      if (historyIndex === -1 && value.length === 0) return;
      if (historyIndex === -1) return;

      const newIndex = historyIndex + 1;
      if (newIndex >= history.length) {
        setValue(tempInput);
        setCursorPosition(tempInput.length);
        setHistoryIndex(-1);
      } else {
        setValue(history[newIndex]);
        setCursorPosition(history[newIndex].length);
        setHistoryIndex(newIndex);
      }
      return;
    }

    // Fallback paste for terminals without bracketed paste (rapid multi-char burst).
    if (
      input &&
      input.length > 1 &&
      !key.ctrl &&
      !key.meta &&
      !key.escape &&
      !key.return &&
      !key.tab &&
      !key.backspace &&
      !key.delete
    ) {
      insertText(input);
      return;
    }

    // Handle regular typing (skip escape sequences or other control keys)
    if (input && input.length === 1 && !key.ctrl && !key.meta && input !== '\r' && input !== '\n' && input !== '\t') {
      const left = value.slice(0, cursorPosition);
      const right = value.slice(cursorPosition);
      setValue(left + input + right);
      setCursorPosition(cursorPosition + 1);
    }
  });

  const renderInput = () => {
    if (value.length === 0) {
      return (
        <Text color="gray">
          <Text backgroundColor="white" color="black">
            {' '}
          </Text>{' '}
          Type a message...
        </Text>
      );
    }

    const lines = value.split('\n');
    if (lines.length === 1) {
      const left = value.slice(0, cursorPosition);
      const charAtCursor = value[cursorPosition] || ' ';
      const right = value.slice(cursorPosition + 1);
      return (
        <Text color="cyan">
          {left}
          <Text color="black" backgroundColor="white">
            {charAtCursor}
          </Text>
          {right}
        </Text>
      );
    }

    return (
      <Box flexDirection="column">
        {lines.map((line, lineIndex) => (
          <Text key={lineIndex} color="cyan">
            {line}
          </Text>
        ))}
      </Box>
    );
  };

  return (
    <Box flexDirection="row" width="100%">
      <Text color="cyan" bold>
        ›{' '}
      </Text>
      <Box flexGrow={1}>{renderInput()}</Box>
    </Box>
  );
};