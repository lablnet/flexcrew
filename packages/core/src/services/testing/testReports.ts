/**
 * Reads what a test run printed. One reader per format (Vitest/Jest JSON, JUnit XML, TAP) plus a
 * best-effort reader for the usual human-readable output. Pure and bounded: test output is
 * untrusted text, so nothing here evaluates it and every field is cut to size.
 */

export const TEST_REPORT_LIMITS = { failures: 30, nameChars: 200, messageChars: 600, fileChars: 400, inputChars: 2_000_000 } as const;

export type TestReportFormat = 'jest-json' | 'junit' | 'tap' | 'text';

export interface TestFailure {
  name: string;
  /** Path as the runner printed it (often relative to the project). */
  file?: string;
  line?: number;
  message: string;
}

export interface TestReport {
  format: TestReportFormat;
  passed: number;
  failed: number;
  skipped: number;
  /** The first failures (bounded); `failed` is the full count. */
  failures: TestFailure[];
}

const clip = (value: unknown, max: number): string => {
  const text = typeof value === 'string' ? value.replace(/\u001b\[[0-9;]*m/g, '').trim() : '';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

function failure(name: unknown, message: unknown, file?: unknown, line?: unknown): TestFailure {
  const cleanFile = clip(file, TEST_REPORT_LIMITS.fileChars);
  return {
    name: clip(name, TEST_REPORT_LIMITS.nameChars) || 'test',
    message: clip(message, TEST_REPORT_LIMITS.messageChars) || 'failed',
    ...(cleanFile ? { file: cleanFile } : {}),
    ...(typeof line === 'number' && Number.isInteger(line) && line > 0 ? { line } : {}),
  };
}

/** `file:line` in a stack or message, preferring a path that is not inside node_modules. */
function locationIn(text: string): { file?: string; line?: number } {
  const pattern = /((?:[A-Za-z]:)?[\w@./\\-]+\.[A-Za-z]{1,5}):(\d+)(?::\d+)?/g;
  let fallback: { file: string; line: number } | undefined;
  for (const match of text.matchAll(pattern)) {
    const found = { file: match[1]!, line: Number(match[2]) };
    if (!/node_modules|node:internal/.test(found.file)) return found;
    fallback ??= found;
  }
  return fallback ?? {};
}

/** Vitest `--reporter=json` and Jest `--json` share this shape. */
function parseJestJson(text: string): TestReport | null {
  const start = text.indexOf('{');
  if (start < 0 || !text.includes('"testResults"')) return null;
  let data: unknown;
  try {
    data = JSON.parse(text.slice(start, text.lastIndexOf('}') + 1));
  } catch {
    return null;
  }
  const root = data as { testResults?: unknown; numPassedTests?: unknown; numFailedTests?: unknown; numPendingTests?: unknown };
  if (!Array.isArray(root.testResults)) return null;
  const failures: TestFailure[] = [];
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  for (const suite of root.testResults as Array<{ name?: unknown; assertionResults?: unknown; message?: unknown; status?: unknown }>) {
    const cases = Array.isArray(suite.assertionResults) ? suite.assertionResults as Array<Record<string, unknown>> : [];
    // A file that failed to load has no cases, only a message.
    if (cases.length === 0 && suite.status === 'failed') {
      failed++;
      if (failures.length < TEST_REPORT_LIMITS.failures) failures.push(failure(suite.name, suite.message, suite.name));
    }
    for (const entry of cases) {
      if (entry.status === 'passed') passed++;
      else if (entry.status === 'failed') {
        failed++;
        if (failures.length >= TEST_REPORT_LIMITS.failures) continue;
        const message = Array.isArray(entry.failureMessages) ? entry.failureMessages.join('\n') : '';
        const where = entry.location && typeof entry.location === 'object' ? (entry.location as { line?: unknown }).line : undefined;
        const line = typeof where === 'number' ? where : locationIn(message).line;
        failures.push(failure(entry.fullName ?? entry.title, message.split('\n').find(part => part.trim()) ?? '', suite.name, line));
      } else skipped++;
    }
  }
  return { format: 'jest-json', passed, failed, skipped, failures };
}

const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"', '&apos;': "'", '&#10;': '\n' };
const unescapeXml = (text: string) => text.replace(/&(?:lt|gt|amp|quot|apos|#10);/g, entity => ENTITIES[entity]!);
/** The value of `name="..."` in a tag, found by plain search (no pattern is built from the name). */
const attribute = (tag: string, name: string): string | undefined => {
  const marker = `${name}="`;
  for (let from = tag.indexOf(marker); from !== -1; from = tag.indexOf(marker, from + 1)) {
    // Must start an attribute, not end another one (`classname=` is not `name=`).
    if (from > 0 && !/\s/.test(tag[from - 1]!)) continue;
    const end = tag.indexOf('"', from + marker.length);
    return end === -1 ? undefined : unescapeXml(tag.slice(from + marker.length, end));
  }
  return undefined;
};

/** JUnit XML, read with patterns (no XML parser, so no entities or external references to resolve). */
function parseJunit(text: string): TestReport | null {
  if (!/<testsuites?[\s>]/.test(text) || !text.includes('<testcase')) return null;
  const failures: TestFailure[] = [];
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  const cases = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
  for (const match of text.matchAll(cases)) {
    const tag = ` ${match[1] ?? ''}`;
    const body = match[2] ?? '';
    if (/<skipped\b/.test(body)) { skipped++; continue; }
    const problem = /<(failure|error)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/.exec(body);
    if (!problem) { passed++; continue; }
    failed++;
    if (failures.length >= TEST_REPORT_LIMITS.failures) continue;
    const detail = unescapeXml((problem[3] ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
    const message = attribute(` ${problem[2] ?? ''}`, 'message') || detail.split('\n').find(part => part.trim()) || 'failed';
    const file = attribute(tag, 'file');
    const lineText = attribute(tag, 'line');
    const where = file ? { file, line: lineText ? Number(lineText) : locationIn(detail).line } : locationIn(detail);
    const name = [attribute(tag, 'classname'), attribute(tag, 'name')].filter(Boolean).join(' › ');
    failures.push(failure(name, message, where.file, where.line));
  }
  return passed + failed + skipped === 0 ? null : { format: 'junit', passed, failed, skipped, failures };
}

/** TAP (`ok 1 - name` / `not ok 2 - name`), with the YAML block under a failure as its message. */
function parseTap(text: string): TestReport | null {
  if (!/^(?:TAP version \d+|1\.\.\d+)\s*$/m.test(text)) return null;
  const lines = text.split('\n');
  const failures: TestFailure[] = [];
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  for (let index = 0; index < lines.length; index++) {
    const match = /^\s*(not ok|ok)\b\s*\d*\s*(?:-\s*)?(.*)$/.exec(lines[index]!);
    if (!match) continue;
    const description = match[2] ?? '';
    if (/#\s*(?:skip|todo)/i.test(description)) { skipped++; continue; }
    if (match[1] === 'ok') { passed++; continue; }
    failed++;
    if (failures.length >= TEST_REPORT_LIMITS.failures) continue;
    const block: string[] = [];
    for (let next = index + 1; next < lines.length && /^\s+\S/.test(lines[next]!) && !/^\s*(?:not ok|ok)\b/.test(lines[next]!); next++) block.push(lines[next]!);
    const detail = block.join('\n');
    const message = /^\s*(?:message|error):\s*['"]?(.+?)['"]?\s*$/m.exec(detail)?.[1] ?? block.find(part => !/^\s*(?:---|\.\.\.)\s*$/.test(part))?.trim() ?? 'failed';
    const where = locationIn(detail);
    failures.push(failure(description.replace(/\s+#.*$/, ''), message, where.file, where.line));
  }
  return passed + failed + skipped === 0 ? null : { format: 'tap', passed, failed, skipped, failures };
}

/** Best effort for the usual human-readable output of Vitest, Jest, pytest and `go test`. */
function parseText(text: string): TestReport | null {
  const lines = text.replace(/\u001b\[[0-9;]*m/g, '').split('\n');
  const failures: TestFailure[] = [];
  const seen = new Set<string>();
  const add = (name: string, message: string, file?: string, line?: number) => {
    const key = `${file ?? ''}|${name}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (failures.length < TEST_REPORT_LIMITS.failures) failures.push(failure(name, message, file, line));
  };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const after = lines.slice(index + 1, index + 12);
    // Vitest: " FAIL  src/a.test.ts > suite > name", then the error and "❯ src/a.test.ts:12:5".
    const vitest = /^\s*(?:FAIL|×)\s+(\S+\.[cm]?[jt]sx?)\s+>\s+(.+)$/.exec(line);
    if (vitest) {
      const message = after.find(part => /Error|expected|Expected/.test(part))?.trim() ?? 'failed';
      const where = locationIn(after.filter(part => part.includes(vitest[1]!)).join('\n'));
      add(vitest[2]!, message, vitest[1], where.line);
      continue;
    }
    // Jest: "● suite › name", then the error, then "at ... (src/a.test.ts:12:5)".
    const jest = /^\s*●\s+(.+\s›\s.+)$/.exec(line);
    if (jest) {
      const where = locationIn(after.join('\n'));
      add(jest[1]!, after.find(part => part.trim())?.trim() ?? 'failed', where.file, where.line);
      continue;
    }
    // pytest: "FAILED tests/test_a.py::test_name - AssertionError: ..."
    const pytest = /^FAILED\s+([^\s:]+)::(\S+)(?:\s+-\s+(.*))?$/.exec(line);
    if (pytest) { add(pytest[2]!, pytest[3] ?? 'failed', pytest[1]); continue; }
    // go test: "--- FAIL: TestName (0.00s)", then "    file_test.go:12: message".
    const go = /^\s*--- FAIL:\s+(\S+)/.exec(line);
    if (go) {
      const detail = /^\s+([\w./-]+\.go):(\d+):\s*(.*)$/.exec(after.find(part => /\.go:\d+:/.test(part)) ?? '');
      add(go[1]!, detail?.[3] ?? 'failed', detail?.[1], detail ? Number(detail[2]) : undefined);
    }
  }
  if (failures.length === 0) return null;
  const count = (pattern: RegExp) => Number(pattern.exec(lines.join('\n'))?.[1] ?? 0);
  const whole = lines.join('\n');
  return {
    format: 'text',
    passed: count(/(\d+) passed/),
    failed: Math.max(seen.size, Number(/(\d+) failed/.exec(whole)?.[1] ?? 0)),
    skipped: count(/(\d+) skipped/),
    failures,
  };
}

/**
 * Read a test run's output. Structured formats are tried first; null means the output is in no
 * format we can read and should be shown as it is.
 */
export function parseTestReport(output: string): TestReport | null {
  const text = output.length > TEST_REPORT_LIMITS.inputChars ? output.slice(-TEST_REPORT_LIMITS.inputChars) : output;
  return parseJestJson(text) ?? parseJunit(text) ?? parseTap(text) ?? parseText(text);
}

export function testReportSummary(report: TestReport): string {
  const parts = [`${report.failed} failed`, `${report.passed} passed`, ...(report.skipped ? [`${report.skipped} skipped`] : [])];
  return parts.join(', ');
}

/** Counts from the most recent `run_tests` result in a chat's messages; null when the agent never ran the tests or the output is unreadable. */
export function lastTestCounts(messages: ReadonlyArray<{ getType(): string; name?: unknown; content: unknown }>): { passed: number; failed: number } | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    if (message.getType() !== 'tool' || message.name !== 'run_tests' || typeof message.content !== 'string') continue;
    const report = parseTestReport(message.content);
    return report ? { passed: report.passed, failed: report.failed } : null;
  }
  return null;
}
