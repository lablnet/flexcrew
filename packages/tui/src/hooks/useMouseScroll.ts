import { useEffect, useEffectEvent } from 'react';
import { useStdout } from 'ink';
import {
  disableMouseTracking,
  enableMouseTracking,
  parseMouseWheelDelta,
} from '../utils/mouseScroll.js';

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
  const { stdout } = useStdout();

  const handleRawData = useEffectEvent((buf: Buffer) => {
    const data = buf.toString();
    const delta = parseMouseWheelDelta(data, linesPerTick);
    if (delta !== 0) {
      onScroll(delta);
    }
  });

  useEffect(() => {
    if (!isActive || !stdout?.isTTY) return;

    enableMouseTracking(stdout);
    process.stdin.on('data', handleRawData);

    return () => {
      process.stdin.off('data', handleRawData);
      disableMouseTracking(stdout);
    };
  }, [isActive, stdout, handleRawData]);
}