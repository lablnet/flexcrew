import { describe, expect, it } from 'vitest';
import { differingPercent, regionBox } from './designCompare.js';

describe('design compare view helpers', () => {
  it('places a region over the picture in percent, and survives an empty size', () => {
    const region = { x: 144, y: 90, width: 288, height: 45, designColor: '#ffffff', buildColor: '#000000', delta: 200 };
    expect(regionBox(region, { width: 1440, height: 900 })).toEqual({ left: '10%', top: '10%', width: '20%', height: '5%' });
    expect(regionBox(region, { width: 0, height: 0 })).toEqual({ left: '0%', top: '0%', width: '0%', height: '0%' });
  });
  it('rounds the differing share to one decimal', () => {
    expect(differingPercent(0.1234)).toBe(12.3);
    expect(differingPercent(0)).toBe(0);
  });
});
