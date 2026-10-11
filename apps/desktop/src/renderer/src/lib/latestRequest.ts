/**
 * Keeps only the answer of the newest request: each `begin()` returns a check that stays true until
 * a newer request begins or `cancel()` is called (the view closed). Used where several loads and
 * actions can be in flight, so an older answer arriving late never replaces a newer one.
 */
export function latestRequest() {
  let current = 0;
  return {
    begin(): () => boolean {
      const mine = ++current;
      return () => mine === current;
    },
    cancel(): void {
      current += 1;
    },
  };
}
