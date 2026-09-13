import { z } from 'zod';
import { CoreTool } from '../base.js';
import { REVIEW_FINDINGS_CARD, encodeChatCard } from '../../services/cards/chatCards.js';
import { FINDING_LIMITS, formatFindings, normalizeFindings } from '../../services/review/findings.js';

export const REPORT_FINDINGS_TOOL_NAME = 'report_findings';

const schema = z.object({
  target: z.string().max(FINDING_LIMITS.targetChars).optional().describe('What was reviewed, in a few words'),
  findings: z.array(z.object({
    file: z.string().describe('Repository-relative path'),
    line: z.number().int().optional().describe('1-based line in the new file'),
    severity: z.enum(['high', 'medium', 'low']).describe('How serious the defect is'),
    summary: z.string().describe('One sentence stating the defect'),
    failureScenario: z.string().optional().describe('Concrete input or state and the wrong outcome'),
  })).max(100).describe('Verified findings, most severe first; empty when nothing survived verification'),
});

/**
 * Lets a reviewing agent hand over its findings as data instead of prose. The result is the
 * findings card (plus a plain list), so the user sees the same thing as after `/code-review`.
 */
export class ReportFindingsTool extends CoreTool<typeof schema> {
  name = REPORT_FINDINGS_TOOL_NAME;
  description =
    'Report code review findings as a structured list. Use it once, after you have checked each finding against the code, ' +
    'with the findings ranked most severe first (an empty list when none survived). Report correctness defects only, not style. ' +
    'Do not also write the findings as text.';
  schema = schema;

  async _call(input: z.infer<typeof schema>): Promise<string> {
    const review = { target: input.target?.trim() || 'the changes', findings: normalizeFindings(input.findings) };
    return `${formatFindings(review)}\n\n${encodeChatCard(REVIEW_FINDINGS_CARD, review)}`;
  }
}
