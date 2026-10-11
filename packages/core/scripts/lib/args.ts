/** Command-line options shared by the benchmark scripts: `--name value` and `--flag`. */
export function commandLine(argv: readonly string[] = process.argv.slice(2)) {
  const value = (name: string): string | undefined => { const at = argv.indexOf(name); return at >= 0 ? argv[at + 1] : undefined; };
  return {
    /** Whether `--name` is present. */
    has: (name: string): boolean => argv.includes(name),
    /** The value after `--name`, if any. */
    value,
    /** The value after `--name`, or `fallback`. */
    option: (name: string, fallback: string): string => value(name) ?? fallback,
  };
}
