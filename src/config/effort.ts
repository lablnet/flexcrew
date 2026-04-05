import { EffortLevel } from '../types/core.js';

export function effortToTemperature(effort?: EffortLevel | string): number | undefined {
  switch (effort?.toLowerCase()) {
    case 'low': return 0.1;
    case 'medium': return 0.3;
    case 'high': return 0.6;
    default: return undefined;
  }
}