import { useEffect, useRef } from 'react';
import { subscribeAppCommands, type AppCommand } from '../lib/appCommands.js';

/** Subscribes to app commands for the component's lifetime; the latest handler is always used. */
export function useAppCommands(handler: (command: AppCommand) => void): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => subscribeAppCommands(command => latest.current(command)), []);
}
