import { normalizeFindings, type ReviewFindings } from '../review/findings.js';
import { testReportSummary, type TestReport } from './testReports.js';

/**
 * Failed tests as findings, so the chat shows them in the same card as review findings ("Fix this
 * one", "Apply fixes", Dismiss). The text comes from test output and is validated like any finding.
 */
export function testFailuresAsFindings(report: TestReport, command: string): ReviewFindings {
  return {
    target: `the test run (${testReportSummary(report)})`.slice(0, 120),
    findings: normalizeFindings(report.failures.map((failure, index) => ({
      id: `T${index + 1}`,
      file: failure.file ?? 'tests',
      line: failure.line ?? 0,
      severity: 'high',
      summary: `Test failed: ${failure.name}`,
      failureScenario: `${failure.message} (run: ${command})`,
    }))),
  };
}
