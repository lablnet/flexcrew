/**
 * Close every item even when some of them throw, then rethrow the first failure.
 * One stuck handle must not stop the others from being released.
 */
export function closeAll(items: Iterable<{ close(): void }>): void {
  let firstError: unknown;
  let failed = false;
  for (const item of items) {
    try {
      item.close();
    } catch (error) {
      if (!failed) { failed = true; firstError = error; }
    }
  }
  if (failed) throw firstError;
}
