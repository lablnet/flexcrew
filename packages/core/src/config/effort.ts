import { EffortLevel } from '../types/core.js';

/**
 * Convert effort level to temperature.
 * 
 * @param effort Effort level
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Temperature
 */
export function effortToTemperature(effort?: EffortLevel | string): number | undefined {
  switch (effort?.toLowerCase()) {
    case 'low': return 0.1;
    case 'medium': return 0.3;
    case 'high': return 0.6;
    default: return undefined;
  }
}