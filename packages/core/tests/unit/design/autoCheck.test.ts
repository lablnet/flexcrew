import { describe, expect, it } from 'vitest';
import { AUTO_CHECK_LIMIT, AUTO_CHECK_PREFIX, decideAutoDesignCheck, isAutoCheckMessage, type AutoCheckInput } from '../../../src/services/design/autoCheck.js';

const ready: AutoCheckInput = { enabled: true, hasHandoffPackage: true, previewRunning: true, routedScreens: 2, changedFiles: 3, lastUserText: 'make the header blue', attemptsSoFar: 0 };

describe('automatic design check', () => {
  it('asks for one check after a turn that changed files, with everything in place', () => {
    const decision = decideAutoDesignCheck(ready)!;
    expect(decision.attempts).toBe(1);
    expect(decision.text.startsWith(AUTO_CHECK_PREFIX)).toBe(true);
    expect(decision.text).toContain('all_screens: true');
  });

  it('stays quiet when off, without a package, preview, remembered page or changed file', () => {
    for (const change of [{ enabled: false }, { hasHandoffPackage: false }, { previewRunning: false }, { routedScreens: 0 }, { changedFiles: 0 }]) {
      expect(decideAutoDesignCheck({ ...ready, ...change })).toBeNull();
    }
  });

  it('continues after its own message only up to the limit, and starts again when the user writes', () => {
    let attempts = 0;
    let last = ready.lastUserText;
    const sent: number[] = [];
    for (let round = 0; round < 5; round += 1) {
      const decision = decideAutoDesignCheck({ ...ready, lastUserText: last, attemptsSoFar: attempts });
      if (!decision) break;
      sent.push(decision.attempts);
      attempts = decision.attempts;
      last = decision.text;
    }
    expect(sent).toEqual(Array.from({ length: AUTO_CHECK_LIMIT }, (_, index) => index + 1));
    expect(decideAutoDesignCheck({ ...ready, lastUserText: 'now the footer', attemptsSoFar: AUTO_CHECK_LIMIT })?.attempts).toBe(1);
    expect(isAutoCheckMessage(`  ${AUTO_CHECK_PREFIX} x`)).toBe(true);
    expect(isAutoCheckMessage('hello')).toBe(false);
  });
});
