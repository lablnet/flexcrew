import { EventEmitter } from 'node:events';
import { useEffect, useEffectEvent } from 'react';
import { useStdin, useStdout } from 'ink';
import {
  disableMouseTracking,
  enableMouseTracking,
  parseMouseWheelDirection,
} from '../utils/mouseScroll.js';

interface InkStdinContext {
  internal_eventEmitter: EventEmitter;
}

interface UseMouseScrollOptions {
  isActive?: boolean;
  linesPerTick?: number;
  onScroll: (deltaLines: number) => void;
}

/**
 * Listen for terminal mouse-wheel events and translate them into scroll deltas.
 * Uses SGR mouse mode; prepends to Ink's stdin listener so wheel events are handled first.
 */
export function useMouseScroll({
  isActive = true,
  linesPerTick = 3,
  onScroll,
}: UseMouseScrollOptions): void {
  const { internal_eventEmitter } = useStdin() as unknown as InkStdinContext;
  const { stdout } = useStdout();

  const handleWheel = useEffectEvent((data: string) => {
    const direction = parseMouseWheelDirection(data);
    if (!direction) return;
    onScroll(direction === 'up' ? linesPerTick : -linesPerTick);
  });

  useEffect(() => {
    if (!isActive || !stdout?.isTTY) return;

    enableMouseTracking(stdout);
    internal_eventEmitter.prependListener('input', handleWheel);

    return () => {
      internal_eventEmitter.removeListener('input', handleWheel);
      disableMouseTracking(stdout);
    };
  }, [isActive, internal_eventEmitter, stdout, handleWheel]);
}