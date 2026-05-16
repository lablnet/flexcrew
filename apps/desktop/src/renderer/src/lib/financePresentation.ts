import type { ChatMessage } from '../../../shared/types.js';

export type FinancePanelTab = 'pulse' | 'budgets' | 'scenarios' | 'records' | 'workspace';

const operationTabs: Record<string, FinancePanelTab> = {
  summary: 'pulse', transactions: 'records', budgets: 'budgets',
  scenarios: 'scenarios', scenario: 'scenarios',
};

/** Follow only structured tool evidence for the selected saved revision, never assistant prose. */
export function latestFinanceEvidence(messages: ChatMessage[], workspaceId?: string, revision?: number) {
  if (!workspaceId || !revision) return null;
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (message.role !== 'tool') continue;
    try {
      const evidence = JSON.parse(message.content);
      if (evidence.workspace?.id !== workspaceId || evidence.workspace?.revision !== revision) continue;
      const tab = operationTabs[evidence.operation];
      if (!tab) continue;
      const month = evidence.result?.month ?? evidence.result?.comparedMonth;
      const records = Array.isArray(evidence.result?.records) ? evidence.result.records : [];
      return {
        key: message.content,
        tab,
        month: typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : null,
        sourceRows: records.map((record: { sourceRow?: unknown }) => record.sourceRow).filter((row: unknown): row is number => Number.isSafeInteger(row) && Number(row) >= 2),
      };
    } catch { /* Non-Finance tool output is ordinary chat content. */ }
  }
  return null;
}

/** Keep host-supplied turn metadata in history while showing the user's question naturally. */
export function financeConversationMessages(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((message) => {
    if (message.role !== 'user') return message;
    const content = message.content.replace(/^\[Finance workspace [^\n]*; ID [^\n]*; revision \d+\]\n/, '');
    return content === message.content ? message : { ...message, content };
  });
}
