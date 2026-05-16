/** Product-grounded Finance Workspace guide, shared by development and static page generation. */
/** @type {import('../src/components/FeatureDirectory.js').Feature} */
export const finance = {
  slug: 'finance',
  title: 'Finance Workspace',
  category: 'Research & data',
  status: 'current',
  eyebrow: 'CLEAR CASH CLARITY. DETERMINISTIC EVIDENCE.',
  headline: 'Make sense of your business numbers with deterministic cash analysis and interactive proposals.',
  summary: 'Import CSV/XLSX statements, inspect cash trends, track category budgets, simulate growth runway, and collaborate with an agent using interactive in-chat proposals.',
  intro: [
    'Finance brings cash flow analysis, category budgeting, runway scenario planning, and conversation-driven financial adjustments into a dedicated desktop workspace. Import bank statements, credit card exports, or accounting records. The agent analyzes actual historical cash movement, answers business questions with verifiable source evidence, and proposes draft updates you can review and approve directly in the chat.',
    'Financial health is grounded in cash movement rather than accounting abstractions or hallucinated totals. Every metric cites specific source rows and calendar months. When you want to add transactions, adjust budget thresholds, or test growth scenarios, the agent presents an interactive proposal card right in your conversation—giving you full control over what enters your draft workspace before you save.',
  ],
  highlights: [
    'Deterministic cash calculations',
    'CSV & XLSX statement import with auto-mapping',
    'Monthly cash pulse & net flow summaries',
    'Category-level budget thresholds & tracking',
    'Runway & what-if scenario simulations',
    'Interactive in-chat proposal cards (Approve & Deny)',
    'Source record audit trail with exact row citations',
    'Revision-controlled atomic workspace persistence',
    'Header workspace switcher & collapsible evidence rail',
    'Clean CSV & spreadsheet exports',
  ],
  image: {
    id: 'overview',
    title: 'The Finance workspace in action',
    description: 'Add a full desktop capture showing the conversation, in-chat proposal card, and supporting cash evidence panel side by side.',
  },
  sections: [
    {
      id: 'cash-over-accounting',
      title: 'Cash movement, grounded in verifiable records',
      paragraphs: [
        'Finance focuses on real cash inflows and outflows rather than accrual estimates. The agent computes monthly net cash, burn rate, and category breakdowns directly from your imported transactions using integer minor units, preventing floating-point rounding errors.',
        'When the agent explains why expenses changed or assesses your runway, it grounds its explanation in immutable saved workspace revisions. Every calculation links back to source row IDs and transaction periods, so you can verify the underlying records immediately.',
      ],
      example: 'Why did payroll and software expenses jump in February 2026? Show me the largest transactions responsible.',
    },
    {
      id: 'statement-import',
      title: 'Import CSV and multi-sheet XLSX statements with flexible mapping',
      paragraphs: [
        'Bring in statements from Stripe, Mercury, Brex, Wise, or traditional banks. The tabular reader decodes RFC 4180 CSVs and Excel workbooks securely without evaluating potentially unsafe formulas.',
        'The interactive column mapper lets you configure transaction dates, descriptions, categories, amounts, and directions (signed numbers or explicit income/expense columns). Formats including ISO (YYYY-MM-DD), day-first (DD/MM/YYYY), and month-first (MM/DD/YYYY) are supported with strict validation.',
      ],
      image: {
        id: 'statement-import',
        title: 'Map and preview your statement columns',
        description: 'Add a capture showing the column mapping dialog with source table headers and sample preview rows.',
      },
    },
    {
      id: 'agent-proposals',
      title: 'Interactive in-chat proposals: review, approve, or deny',
      paragraphs: [
        'Agent collaboration is safe and interactive. Instead of allowing automated tools to overwrite your data silently, the agent uses structured proposal cards for new transactions, budget limits, scenario assumptions, and workspace settings.',
        'Proposed edits render inline in your conversation timeline. Click “Approve & Apply” to apply the change directly to your workspace draft, or “Deny” to cancel it. The card locks its approved state permanently in your chat history and updates the workspace as an unsaved draft, allowing you to inspect the result before clicking “Save workspace”.',
      ],
      image: {
        id: 'proposal-card',
        title: 'Approve or deny proposed transactions in chat',
        description: 'Add a capture of the inline Proposed Transaction card with amount, category, date, and the Approve & Apply button.',
      },
      example: 'Add a $100.00 income transaction under Payroll for February 2026 for a client consulting reimbursement.',
    },
    {
      id: 'budgets-and-guards',
      title: 'Track category spending against explicit monthly budgets',
      paragraphs: [
        'Define spending caps per category for specific calendar months. The Budget Guard view calculates total spent against your limit, highlighting over-budget areas in red and remaining headroom in green.',
        'Ask the agent to evaluate your spending against budget limits. If an unexpected expense pushes a category over limit, the agent identifies the responsible transactions and can propose a revised budget threshold for your approval.',
      ],
      example: 'Which expense categories exceeded our budget in Q1, and by how much?',
    },
    {
      id: 'scenario-planning',
      title: 'Simulate hiring, price changes, and growth runway in What-If Studio',
      paragraphs: [
        'Test business decisions before committing funds. What-If Studio models starting cash, monthly income changes, recurring cost increases, and one-time capital expenses over a 12-month timeline.',
        'Compare optimistic, base-case, and conservative scenarios side by side. The runway calculator calculates the exact month cash drops below zero and shows how changes in monthly burn alter your business horizon.',
      ],
      image: {
        id: 'scenario-studio',
        title: 'Model runway and scenarios side by side',
        description: 'Add a capture of What-If Studio comparing base runway with a new hiring scenario.',
      },
      example: 'Model a scenario where we hire two engineers at $8,000/month in April and increase SaaS revenue by 15%. What is our new runway?',
    },
    {
      id: 'header-switcher',
      title: 'Switch workspaces cleanly with collapsible evidence rails',
      paragraphs: [
        'Keep your screen focused on the work. The compact header dropdown lets you jump between client accounts, subsidiary companies, or historical years with zero clutter.',
        'The supporting evidence rail—displaying Cash Pulse, Budgets, Scenarios, Records, and Workspace settings—collapses with a single click, giving full width to your conversational analysis and in-chat proposal cards.',
      ],
    },
  ],
  workflow: [
    'Import a bank CSV or XLSX spreadsheet and confirm column mappings.',
    'Inspect the Cash Pulse dashboard to review net monthly inflows and outflows.',
    'Set category budget thresholds in Budget Guard to catch spend spikes.',
    'Ask questions about variance, cash runway, or anomalous vendor expenses.',
    'Review interactive proposal cards in chat to apply transactions or budget updates to your draft.',
    'Simulate growth or cost adjustments in What-If Studio, then save the verified workspace revision.',
  ],
  notes: [
    'Finance is implemented in the desktop application.',
    'Calculations evaluate verified cash transactions and never guess missing numbers.',
    'The Finance agent operates in a dedicated sandbox with zero direct write access; workspace mutations require explicit user approval.',
  ],
  related: ['datahub', 'permissions', 'models', 'sessions'],
};

