const NAMES: Record<string, string> = { write_file: 'Write files in a workspace' };

/** Plain-language name of a remembered tool. */
export const approvalRuleLabel = (tool: string): string => NAMES[tool] ?? tool;
