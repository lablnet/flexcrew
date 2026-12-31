/**
 * `pnpm start -- -p "hi"` hands the `--` on to the script, where it would mean "no more options" and turn
 * `-p` into part of the prompt. Only a separator in first place is dropped: a later one is the user's own.
 */
export function withoutLeadingSeparator(argv: readonly string[]): string[] {
  const [node, script, first, ...rest] = argv;
  return first === '--' ? [node, script, ...rest] : [...argv];
}
