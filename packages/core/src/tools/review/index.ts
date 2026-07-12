import { ReportFindingsTool, REPORT_FINDINGS_TOOL_NAME } from './reportFindings.js';

export const reportFindingsTool = new ReportFindingsTool();
export const REVIEW_TOOLS = [reportFindingsTool];
export { REPORT_FINDINGS_TOOL_NAME };
