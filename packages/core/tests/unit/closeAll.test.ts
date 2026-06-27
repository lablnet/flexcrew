import { describe, expect, it } from 'vitest';
import { closeAll } from '../../src/utils/closeAll.js';

describe('closeAll', () => {
  it('closes every item even when some throw, then rethrows the first failure', () => {
    const closed: string[] = [];
    const item = (name: string, fail?: string) => ({ close: () => { closed.push(name); if (fail) throw new Error(fail); } });
    expect(() => closeAll([item('a'), item('b', 'first'), item('c', 'second'), item('d')])).toThrow('first');
    expect(closed).toEqual(['a', 'b', 'c', 'd']);
  });

  it('does nothing for an empty list', () => {
    expect(() => closeAll([])).not.toThrow();
  });
});
