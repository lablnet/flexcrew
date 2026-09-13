import { useMemo, useRef } from 'react';

/**
 * Lets only the newest of several overlapping requests show its answer. `begin()` starts a request and
 * returns a function that says whether it is still the newest; `invalidate()` makes every request that
 * is in flight stale (for example when another chat is opened).
 */
export function useLatestRequest() {
  const latest = useRef(0);
  // One stable object for the life of the component, so hooks that list it as a dependency do not run again on every render.
  return useMemo(() => ({
    begin: () => {
      const ticket = ++latest.current;
      return () => ticket === latest.current;
    },
    invalidate: () => { latest.current += 1; },
  }), []);
}
