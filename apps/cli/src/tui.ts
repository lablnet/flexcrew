import React from 'react';
import { render } from 'ink';
import { App } from '@agentbuild/tui/App.js';
import { AgentConfig } from '@agentbuild/core/types/core.js';
import {
  disableBracketedPaste,
  disableMouseTracking,
} from '@agentbuild/tui/utils/mouseScroll.js';

function enterAltScreen(): void {
  process.stdout.write('\x1b[?1049h');
  process.stdout.write('\x1b[3J\x1b[H\x1b[2J');
}

function exitAltScreen(): void {
  disableMouseTracking(process.stdout);
  disableBracketedPaste(process.stdout);
  process.stdout.write('\x1b[?1049l');
}

export function runTui(config: AgentConfig): void {
  enterAltScreen();

  const handleExit = () => {
    exitAltScreen();
    console.log('\nSession ended.');
    process.exit(0);
  };

  process.on('SIGINT', handleExit);
  process.on('SIGTERM', handleExit);
  process.on('exit', () => {
    process.stdout.write('\x1b[?1049l');
  });

  try {
    const { waitUntilExit } = render(React.createElement(App, { config }));

    waitUntilExit().then(() => {
      handleExit();
    }).catch((e) => {
      exitAltScreen();
      console.error('Fatal TUI error:', e);
      process.exit(1);
    });
  } catch (e) {
    exitAltScreen();
    console.error('Fatal initialization error:', e);
    process.exit(1);
  }
}