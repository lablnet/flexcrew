import React from 'react';
import { render } from 'ink';
import { App } from '@flexcrew/tui/App.js';
import { AgentConfig } from '@flexcrew/core/types/core.js';
import {
  disableBracketedPaste,
  disableMouseTracking,
} from '@flexcrew/tui/utils/mouseScroll.js';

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

  let unmountTui: (() => void) | undefined;
  const handleExit = () => {
    exitAltScreen();
    console.log('\nSession ended.');
    process.exit(0);
  };
  const handleSignal = () => {
    if (unmountTui) {
      unmountTui();
    } else {
      handleExit();
    }
  };

  process.on('SIGINT', handleSignal);
  process.on('SIGTERM', handleSignal);
  process.on('exit', () => {
    process.stdout.write('\x1b[?1049l');
  });

  try {
    const { waitUntilExit, unmount } = render(React.createElement(App, { config }));
    unmountTui = unmount;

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