# Finance

Finance is a desktop workspace for business cash analysis and planning. Import bank or
accounting exports, see where cash went, set category budgets, model what-if scenarios,
and ask the Finance agent questions that are answered with calculations and cited rows.

Finance analyses **cash movement**, not accounting profit. It does not connect to banks,
make payments, fetch exchange rates, or give tax advice.

Open it from **Finance** in the sidebar.

## Workspaces

A workspace holds one imported dataset in a single currency, plus its budgets and scenarios.

- **Explore sample business** loads fictional data so you can try everything safely.
- **Import CSV / XLSX** starts a new workspace draft. Map the columns (date, amount, and
  optionally description, category, type, currency), choose the date convention
  (ISO, day-first or month-first), and say whether amounts are signed or a type column
  marks income/expense. Spreadsheet formulas are rejected, never evaluated. Rows that look
  like duplicates are flagged but kept.
- Supported currencies: USD, PKR, EUR, GBP, CAD, AUD — one per workspace.
- Limits: 5 MB per file, 20,000 transactions, 2,000 budgets and 50 scenarios per workspace.

### Drafts and saving

Every change — an import, a transaction edit, a budget, a scenario, an approved agent
proposal — goes into an unsaved **draft**. Choose **Save workspace** to keep it, or
**Discard draft** to return to the last saved revision. Each save increases the workspace
revision; saving a workspace that changed elsewhere since you opened it is refused, so
nothing is overwritten silently. While a draft has unsaved changes you cannot switch
workspaces, import, or ask the agent.

### Deleting a workspace

Open the workspace menu in the header and choose **Delete workspace…**. Confirm in the
dialog. Deletion is permanent and removes the transactions, budgets and scenarios; your
original import file is not touched. It is refused if the workspace changed since you opened
it, or while the agent is answering. Past Finance chats stay in Recents, but their proposals
can no longer be approved. Afterwards the next saved workspace opens, or a fresh
conversation if none remain.

## Evidence and plans panel

| Tab | What it shows |
|-----|---------------|
| **Cash Pulse** | Last 12 months of cash in/out, spending breakdown for the selected month, monthly summary table with **Export summary** (CSV). Missing months are never assumed to be zero. |
| **Budgets** | Category limits for the selected month, actual spend and variance (positive = over budget). Budgets are per category **and** month. |
| **Scenarios** | What-if Studio: starting cash, baseline cash in/out, extra monthly costs, cash-in change (%) and one-time costs, with the resulting runway. |
| **Records** | Month-over-month expense changes, and the source transactions with their row numbers. **Add transaction**, edit or delete rows, and **Export records** (CSV). |
| **Workspace** | Name, source file, transaction count, revision, and duplicate warnings. |

With **Follow agent** on, the panel switches to the tab and month the agent just used and
highlights the rows it cited.

### Row numbers

Row numbers match the source file (the header is row 1), so agent citations can be checked
against the original export. Added transactions continue after the last row, and a deleted
row's number is never reused.

## Asking Finance

Questions are answered against the **saved** revision shown under the message box; save or
discard a draft first. The agent uses two tools:

- `finance_analyze` — read-only summaries, filtered transactions, budget variance and
  scenario calculations, always for the bound saved revision.
- `finance_propose_edit` — proposes a change: add, correct or delete a transaction, set a
  budget, add a scenario, or rename the workspace.

The agent cannot change your data. Proposals appear as cards in the conversation:

| Card status | Meaning |
|-------------|---------|
| Pending (**Approve & Apply** / **Deny**) | Can be applied to the current draft. |
| **Applied to Draft** | Applied, not yet saved. Discarding the draft or reloading undoes it and the card can be approved again. |
| **Saved** | Applied and saved with the workspace. |
| **Rejected** | You denied it. |
| **Outdated** | Made for another workspace or an older saved revision. Ask again for a fresh proposal. |

Every proposal is validated before its card is shown, and again when you approve it, using
the same rules as manual edits and saving. Approving a correction or deletion is also refused,
with an explanation, if that row was edited in the draft after the proposal was made.

## Data and privacy

Saved workspaces are JSON documents in `$FLEXCREW_HOME/finance/workspaces/` (normally
`~/.flexcrew/finance/workspaces/`), written atomically with a per-workspace lock and private
file permissions. Transaction text is treated as data, never as instructions to the agent.
Proposal decisions (rejected/saved) are remembered on this device only.

## For developers

- Core services: `packages/core/src/services/finance/`
  - `analysis.ts` (import validation, monthly totals), `planning.ts` (budgets, scenarios),
    `mappedImport.ts` / `importFile.ts` (CSV/XLSX mapping, host-only parsing)
  - `edits.ts` — every draft edit, shared by the UI, the proposal tool and approval
  - `proposals.ts` (proposal parsing and card status), `forms.ts` (form text ↔ minor units),
    `exports.ts` (CSV exports), `store.ts` (persistence), `context.ts` (per-turn snapshot binding)
- Agent: `agent/FinanceAgent.ts`, tools in `tools/finance/`, role prompt in
  `prompts/tools/roles/finance.ts`.
- Desktop: `FinancePage` composes `useFinanceWorkspace` (catalog, draft, saves, deletion),
  `useFinancePageState` (panel and import UI state) and `useFinanceProposals` (cards);
  components under `components/finance/` are presentational.
- Tests: `pnpm --filter @flexcrew/core test` (finance unit tests under `tests/unit/finance/`
  and `tests/finance*.test.ts`) and `pnpm --filter @flexcrew/desktop test:finance`
  (Electron UI smoke test).
