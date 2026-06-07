/** Quote one POSIX shell argument without permitting expansion or command substitution. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}
