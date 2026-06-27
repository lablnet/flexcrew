/**
 * Index to move to for a roving-focus control (radio group, menu) when `key` is pressed, or null when
 * the key isn't a navigation key. Arrow keys wrap around; Home/End jump to the ends.
 */
export function nextRovingIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  // Nothing focused yet (current < 0): Down/Right start at the first item, Up/Left at the last.
  if (current < 0 && (key === 'ArrowDown' || key === 'ArrowRight')) return 0;
  if (current < 0 && (key === 'ArrowUp' || key === 'ArrowLeft')) return count - 1;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown': return (current + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp': return (current - 1 + count) % count;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return null;
  }
}
