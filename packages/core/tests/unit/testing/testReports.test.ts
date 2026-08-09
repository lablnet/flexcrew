import { describe, expect, it } from 'vitest';
import { parseTestReport, testReportSummary, TEST_REPORT_LIMITS } from '../../../src/services/testing/testReports.js';
import { isTestRunReview, rerunFailedTestsMessage, testFailuresAsFindings } from '../../../src/services/testing/testFindings.js';
import { parseReviewFindings } from '../../../src/services/review/findings.js';

describe('Vitest / Jest JSON', () => {
  const json = JSON.stringify({
    numPassedTests: 1, numFailedTests: 1,
    testResults: [
      { name: '/p/src/a.test.ts', status: 'failed', assertionResults: [
        { status: 'passed', fullName: 'adds' },
        { status: 'failed', fullName: 'math subtracts', failureMessages: ['AssertionError: expected 1 to be 2\n    at /p/node_modules/x/run.js:1:1\n    at /p/src/a.test.ts:14:20'] },
        { status: 'pending', fullName: 'later' },
      ] },
      { name: '/p/src/broken.test.ts', status: 'failed', message: 'SyntaxError: Unexpected token', assertionResults: [] },
    ],
  });
  it('reads counts and failures with file and line, even after other output', () => {
    const report = parseTestReport(`> vitest run --reporter=json\n\n${json}\n`)!;
    expect(report).toMatchObject({ format: 'jest-json', passed: 1, failed: 2, skipped: 1 });
    expect(report.failures[0]).toEqual({ name: 'math subtracts', message: 'AssertionError: expected 1 to be 2', file: '/p/src/a.test.ts', line: 14 });
    expect(report.failures[1]).toMatchObject({ file: '/p/src/broken.test.ts', message: 'SyntaxError: Unexpected token' });
    expect(testReportSummary(report)).toBe('2 failed, 1 passed, 1 skipped');
  });
});

describe('JUnit XML', () => {
  const xml = `<?xml version="1.0"?><testsuites><testsuite name="s" tests="4">
    <testcase classname="pkg.Math" name="adds" time="0.1"/>
    <testcase classname="pkg.Math" name="divides" file="src/math_test.py" line="22"><failure message="expected 2 &lt; 1">Traceback...</failure></testcase>
    <testcase classname="pkg.Io" name="reads"><error><![CDATA[IOError: gone
      at src/io.ts:9:3]]></error></testcase>
    <testcase classname="pkg.Io" name="later"><skipped/></testcase>
  </testsuite></testsuites>`;
  it('reads cases, failures, errors and skips without an XML parser', () => {
    const report = parseTestReport(xml)!;
    expect(report).toMatchObject({ format: 'junit', passed: 1, failed: 2, skipped: 1 });
    expect(report.failures[0]).toEqual({ name: 'pkg.Math › divides', message: 'expected 2 < 1', file: 'src/math_test.py', line: 22 });
    expect(report.failures[1]).toEqual({ name: 'pkg.Io › reads', message: 'IOError: gone', file: 'src/io.ts', line: 9 });
  });
  it('does not expand entities it does not know', () => {
    const report = parseTestReport('<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><testsuite><testcase name="a"><failure message="&e;"/></testcase></testsuite>')!;
    expect(report.failures[0]!.message).toBe('&e;');
  });
});

describe('TAP', () => {
  it('reads ok / not ok lines with the detail block', () => {
    const report = parseTestReport(`TAP version 13\n1..4\nok 1 - adds\nnot ok 2 - divides\n  ---\n  message: 'expected 2 to equal 1'\n  at: src/math.test.js:8:5\n  ...\nok 3 - later # SKIP not ready\nnot ok 4 - broken\n`)!;
    expect(report).toMatchObject({ format: 'tap', passed: 1, failed: 2, skipped: 1 });
    expect(report.failures[0]).toEqual({ name: 'divides', message: 'expected 2 to equal 1', file: 'src/math.test.js', line: 8 });
    expect(report.failures[1]).toEqual({ name: 'broken', message: 'failed' });
  });
});

describe('human-readable output', () => {
  it('reads Vitest failures', () => {
    const report = parseTestReport(` FAIL  src/a.test.ts > math > subtracts\nAssertionError: expected 1 to be 2\n ❯ src/a.test.ts:14:20\n\n Tests  1 failed | 3 passed (4)\n`)!;
    expect(report).toMatchObject({ format: 'text', failed: 1, passed: 3 });
    expect(report.failures[0]).toEqual({ name: 'math > subtracts', message: 'AssertionError: expected 1 to be 2', file: 'src/a.test.ts', line: 14 });
  });
  it('reads Jest, pytest and go test failures', () => {
    expect(parseTestReport(`  ● math › subtracts\n\n    expect(received).toBe(expected)\n\n      at Object.<anonymous> (src/a.test.js:7:15)\n`)!.failures[0]).toMatchObject({ name: 'math › subtracts', file: 'src/a.test.js', line: 7 });
    expect(parseTestReport(`FAILED tests/test_math.py::test_divide - ZeroDivisionError: division by zero\n1 failed, 2 passed in 0.1s\n`)!).toMatchObject({ failed: 1, passed: 2, failures: [{ name: 'test_divide', file: 'tests/test_math.py', message: 'ZeroDivisionError: division by zero' }] });
    expect(parseTestReport(`--- FAIL: TestDivide (0.00s)\n    math_test.go:12: got 1, want 2\nFAIL\n`)!.failures[0]).toEqual({ name: 'TestDivide', message: 'got 1, want 2', file: 'math_test.go', line: 12 });
  });
  it('returns null for output in no known format, and for a passing run without structure', () => {
    expect(parseTestReport('all good\n')).toBeNull();
    expect(parseTestReport('')).toBeNull();
  });
});

describe('bounds and the findings card', () => {
  it('keeps a bounded list but the full count, strips colour codes and cuts long text', () => {
    const lines = Array.from({ length: 80 }, (_, index) => `not ok ${index + 1} - \u001b[31mtest ${index}\u001b[0m ${'x'.repeat(500)}`);
    const report = parseTestReport(`1..80\n${lines.join('\n')}\n`)!;
    expect(report.failed).toBe(80);
    expect(report.failures).toHaveLength(TEST_REPORT_LIMITS.failures);
    expect(report.failures[0]!.name.length).toBeLessThanOrEqual(TEST_REPORT_LIMITS.nameChars);
    expect(report.failures[0]!.name).not.toContain('\u001b');
  });
  it('turns failures into findings the card accepts', () => {
    const report = parseTestReport(`1..2\nnot ok 1 - divides\n  at: src/math.test.js:8:5\nok 2 - adds\n`)!;
    const review = testFailuresAsFindings(report, 'npm test');
    expect(parseReviewFindings(JSON.parse(JSON.stringify(review)))).toEqual(review);
    expect(review.findings[0]).toMatchObject({ file: 'src/math.test.js', line: 8, severity: 'high', summary: 'Test failed: divides' });
    expect(review.target).toContain('1 failed, 1 passed');
  });
});

describe('failed tests card actions', () => {
  const report = { passed: 1, failed: 2, skipped: 0, failures: [{ name: 'adds', file: 'src/a.test.ts', line: 4, message: 'boom' }, { name: 'subtracts', message: 'bang' }] } as unknown as Parameters<typeof testFailuresAsFindings>[0];
  it('tells a test list from a code review and asks to run only the failures', () => {
    const review = testFailuresAsFindings(report, 'pnpm test');
    expect(isTestRunReview(review)).toBe(true);
    expect(isTestRunReview({ target: 'the working tree', findings: review.findings })).toBe(false);
    expect(isTestRunReview({ target: review.target, findings: [{ ...review.findings[0]!, summary: 'A real bug' }] })).toBe(false);
    const message = rerunFailedTestsMessage(review.findings);
    expect(message).toContain('these 2 failed tests');
    expect(rerunFailedTestsMessage(review.findings.slice(0, 1))).toContain('Run only this failed test again');
    expect(message).toContain('- adds (src/a.test.ts:4)');
    expect(message).toContain('- subtracts\n'.trim());
    expect(rerunFailedTestsMessage([])).toBe('');
  });
});

describe('lastTestCounts', () => {
  const tool = (name: string, content: string) => ({ getType: () => 'tool', name, content });
  it('reads the most recent run_tests result', async () => {
    const { lastTestCounts } = await import('../../../src/services/testing/testReports.js');
    const tap = (ok: number, bad: number) => [...Array(ok).fill('ok 1 - a'), ...Array(bad).fill('not ok 2 - b')].join('\n') + `\n1..${ok + bad}`;
    const counts = lastTestCounts([tool('run_tests', tap(1, 1)), { getType: () => 'ai', content: 'x' }, tool('run_tests', tap(3, 0))]);
    expect(counts).toEqual({ passed: 3, failed: 0 });
    expect(lastTestCounts([tool('read_file', 'x')])).toBeNull();
  });
});
