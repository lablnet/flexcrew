# Finance

Finance is a desktop workspace for business cash analysis and planning. Import bank or
accounting exports, see where cash went, set category budgets, model what-if scenarios,
track investment holdings at live prices, and ask the Finance agent questions that are
answered with calculations and cited rows, prices and exchange rates.

Finance analyses **cash movement**, not accounting profit. It does not connect to banks,
make payments, place trades, give investment advice, or give tax advice. Live prices and
exchange rates are optional and off until you turn them on (see [Markets and portfolio](#markets-and-portfolio)).

Open it from **Finance** in the sidebar.

## Workspaces

A workspace holds one imported dataset in a single currency, plus its budgets,
scenarios and investment holdings.

- **Explore sample business** loads fictional data so you can try everything safely.
- **Import CSV / XLSX** starts a new workspace draft. Map the columns (date, amount, and
  optionally description, category, type, currency), choose the date convention
  (ISO, day-first or month-first), and say whether amounts are signed or a type column
  marks income/expense. Spreadsheet formulas are rejected, never evaluated. Rows that look
  like duplicates are flagged but kept.
- Supported currencies are USD, PKR, EUR, GBP, CAD and AUD. Each workspace has one currency
  that every figure is shown in. A file with rows in several of them can still be imported
  (see below).
- Limits: 5 MB per file, 20,000 transactions, 2,000 budgets, 50 scenarios and 200 holdings
  per workspace.

### Transactions in several currencies

When an import has rows in more than one currency, the mapper shows the currencies it found and
asks which one is the workspace currency (the one most rows use is suggested). Choose
**Convert and use mapped data** to convert every other row to it at the rate published for
that transaction's date, from Frankfurter. Weekends and holidays have no published rate, so the
last business day before is used (at most a week back). This needs market data turned on in
Settings → Market data. If a date has no published rate, the import stops and names the row.
No rate is ever estimated.

Each converted transaction keeps its original amount, currency, the rate and the rate's date.
The Records tab shows them under the converted amount, for example "100.00 EUR at 1.1
(2026-01-02)", **Export records** adds them as extra columns, and the Finance agent can cite
them. All totals, budgets and scenarios use the converted amounts. Correcting only the
category or description keeps the conversion record. Changing the date or amount keeps your new
amount and clears the original, since it no longer applies. A row dated today (or later) uses the
latest published rate. Possible duplicates are judged on the amounts as written, so a dollar row
and a euro row that convert to the same amount are not flagged.

### Drafts and saving

Every change — an import, a transaction edit, a budget, a scenario, an approved agent
proposal — goes into an unsaved **draft**. Choose **Save workspace** to keep it, or
**Discard draft** to return to the last saved revision. Each save increases the workspace
revision; saving a workspace that changed elsewhere since you opened it is refused, so
nothing is overwritten silently. While a draft has unsaved changes you cannot switch
workspaces, import, or ask the agent.

### Deleting a workspace

Open the workspace menu in the header and choose **Delete workspace…**. Confirm in the
dialog. Deletion is permanent and removes the transactions, budgets, scenarios and
holdings; your original import file is not touched. It is refused if the workspace changed since you opened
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
| **Portfolio** | Investment holdings valued at the latest prices, converted into the workspace currency. **Add holding**, edit or remove holdings, **Refresh prices**, and **Show risk** for one holding. |
| **Workspace** | Name, source file, transaction count, revision, and duplicate warnings. |

With **Follow agent** on, the panel switches to the tab and month the agent just used and
highlights the rows it cited.

### Row numbers

Row numbers match the source file (the header is row 1), so agent citations can be checked
against the original export. Added transactions continue after the last row, and a deleted
row's number is never reused.

## Asking Finance

Questions are answered against the **saved** revision shown under the message box; save or
discard a draft first. The agent uses three tools (it can also ask you a multiple-choice question):

- `finance_analyze` reads summaries, filtered transactions, budget variance, scenario
  calculations and the saved holdings, always for the bound saved revision.
- `finance_market` reads market data. It values the saved holdings and looks up quotes,
  daily price history, historical risk, exchange rates and currency conversions. It works
  only after you turn on market data, and it reports a reason instead of a number when a
  lookup fails.
- `finance_propose_edit` proposes one change. It can add, correct or delete a transaction,
  set a budget, add a scenario, rename the workspace, or add, correct or remove a holding.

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
with an explanation, if that row or holding was edited in the draft after the proposal was made.

## Markets and portfolio

### Turning on market data

Open **Settings → Market data**.

1. Switch on **Use live market data**. Nothing is sent to any market data service before this.
2. Choose where prices come from. **Exchange rates only** needs no key. For prices, choose
   Twelve Data or Alpha Vantage and paste your own API key from that provider's website.
3. Choose **Save changes**.

The key is stored encrypted on this computer, like model API keys, and is only sent to the
provider you chose. Settings shows that a key is saved but never shows the key again. A key
belongs to one provider, so switching provider asks for a new key, and choosing
**Exchange rates only** forgets the saved key.

| Service | Used for | Key | Free plan (checked 26 Nov 2026) |
|---------|----------|-----|---------------------------------|
| [Frankfurter](https://frankfurter.dev) | Exchange rates, including PKR | None | Free, including commercial use. No daily cap; caching allowed. |
| [Twelve Data](https://twelvedata.com/pricing) | Prices and daily history | Your own | 800 requests a day, 8 a minute, for personal or test use. Reports each price's currency. |
| [Alpha Vantage](https://www.alphavantage.co/premium/) | Prices and daily history | Your own | 25 requests a day, end-of-day prices, last 100 trading days, personal non-commercial use. Does not report a currency. |

Your plan's terms apply. Free plans are for personal use; use a paid plan for business use.

Finance sends only the ticker symbols and currency codes it needs. Transactions, amounts,
cost basis and workspace names never leave your computer.

### Holdings

A holding is one investment you own. It has a ticker symbol, the quantity (up to 8 decimals,
so fractional shares work), the currency it trades in, and optionally the total you paid, a name
and the purchase date. There is one holding per symbol; when you buy more, update its
quantity and total paid. Choose the currency the investment trades in yourself. Finance never
guesses it, because Alpha Vantage does not report one and a wrong currency would misvalue the
holding. Holdings are part of the workspace draft like everything else, so they are kept only
after **Save workspace**. Up to 200 holdings per workspace.

### Importing a brokerage statement

**Import statement…** in the Portfolio tab reads the positions (or holdings) export from your
broker, as CSV or XLSX. The file is read on your computer and formulas are never run.

1. Choose the file, then the sheet if it has several.
2. Match the columns. Symbol and quantity are required; total cost, currency and name are
   optional. FlexCrew suggests columns from common header names, and you can change each one.
3. Choose a currency for rows without one (or map a currency column).
4. Choose what happens to your current holdings. **Update** sets each symbol in the statement
   to the statement's quantity and total cost, adds symbols you did not have, and keeps the rest.
   **Replace** makes the statement your full list.
5. Choose **Add to draft**, then **Save workspace**.

A workspace keeps one holding per symbol. If you hold the same symbol in two accounts, that
holding is the combined position, so updating from one account's statement sets it to that
account's quantity only. Import a statement that covers all accounts, or correct that holding by
hand afterwards.

Rows for the same symbol (separate lots) are added together exactly, and the total cost is
rounded to the cent once, at the end. A total cost is kept only when every lot has one. Rows
without a symbol (totals, cash lines), short positions and rows FlexCrew cannot read are
skipped, and the first few are listed with the reason. Negative numbers are recognised however
the broker writes them: `-5`, `(5)`, `5-` or with a Unicode minus. Amounts may include currency
signs or codes and comma thousands grouping, such as `$1,234.50` (so `1,234` always means one
thousand two hundred and thirty four). Decimal commas such as `1,5`, and percentages, are
refused rather than guessed.

### Valuation

The Portfolio tab values each holding as quantity × latest price, then converts it into the
workspace currency with the latest exchange rate. Each holding shows its price and
price date, and converted holdings also show the rate and its date. The line under the total names
the price provider and the exchange rate source.

- Money is calculated with exact decimals and rounded once to the cent.
- A holding that cannot be valued (unknown symbol, no rate, or the provider prices it in a
  different currency than the holding) shows the reason and is left out of the totals. It is
  never counted as zero.
- Gain or loss is shown only for holdings with a total paid. For holdings in another currency,
  the cost is converted at the same latest rate, so gains do not include currency movements.
- Prices may be end-of-day, especially on free plans. They are not live trading quotes.
- London prices quoted in pence (GBp) are converted to pounds exactly before valuing.

Opening the Portfolio tab uses recent answers from the cache. **Refresh prices** asks the
provider again for anything older than a minute (a second click within a minute changes
nothing, so the button cannot use up a daily allowance).

Requests are paced to the plan. Twelve Data's free plan allows 8 a minute, so a refresh waits
for free slots for up to about a minute, then reports the limit for the remaining holdings.
Prices already fetched are kept, and the next refresh continues with the rest.

**Show risk** loads about 100 trading days of closing prices for one holding and shows the
return over that period, the annualized volatility (needs at least 21 prices) and the largest
fall from a peak, with its dates. These describe past prices and are not a forecast.

### Company details

**Company details** on a holding shows what the price provider reports about the company: name,
sector and industry, a short description, market value, price to earnings, earnings per share,
dividend yield, profit margin, the 52-week range, and the last four quarters of reported versus
expected earnings. Figures are shown as the provider reports them and are not used in any
calculation. They are cached for a day.

What you get depends on your plan (checked on the providers' pages, 26 Nov 2026):

| Provider | Free plan | Paid plans |
|---|---|---|
| Alpha Vantage | Earnings history only. Company overview is a premium function. | Overview and earnings |
| Twelve Data | None of these | Grow: profile and earnings. Pro and above: also key statistics. |

Anything your plan does not include is listed under the details as "not included in your plan",
and nothing is filled in for it. That answer is remembered for 6 hours, so asking again does not
use up your plan's requests; a new API key is asked again straight away. One lookup makes two
requests (Alpha Vantage) or three (Twelve Data, where they count towards the per-minute pacing).
The Finance agent can read the same details (`finance_market` operation `fundamentals`).

### Portfolio risk

**Measure portfolio** replays the holdings you have today over up to 100 trading days. Each
day's value is today's quantity of every holding times that day's closing price, converted at
today's exchange rate, in exact money. The panel shows:

- a small chart of that value over time, with the first and last value
- the portfolio's return over the period, its annualized volatility and its largest fall
- each holding's weight, return and volatility
- how the holdings move together: the correlation of their daily returns, from 1 (always move
  together) through 0 (unrelated) to -1 (move opposite ways)

Only days every holding has a price for are used, so a missing day never looks like a fall. A
recently listed holding with a short price history shortens the whole period; the panel then
says how many days were used and which holding limited them.
Holdings without usable history (an unknown symbol, a currency mismatch, no exchange rate) are
listed with the reason and left out of every figure. This is not your actual past performance:
it ignores when you bought or sold, and currency movements for holdings in other currencies.
The Finance agent can run the same measurement (`finance_market` operation `portfolio_risk`); for
very large portfolios it sees correlations for the 12 largest holdings only.

Answers are cached on this computer so free plan limits last. Quotes are kept for 30 minutes,
daily history for 12 hours, latest rates for an hour, and rates for past dates for 30 days. An
unknown symbol is remembered for 6 hours so it does not use up the daily limit.

### What Finance will not do

Finance does not recommend buying or selling, does not place trades, and does not connect to
brokerage accounts. When a price or rate is unavailable it says so rather than estimating one.

## Data and privacy

Saved workspaces are JSON documents in `$FLEXCREW_HOME/finance/workspaces/` (normally
`~/.flexcrew/finance/workspaces/`), written atomically with a per-workspace lock and private
file permissions. Transaction text is treated as data, never as instructions to the agent.
Proposal decisions (rejected/saved) are remembered on this device only. Cached market
answers are kept in `$FLEXCREW_HOME/finance/market/cache.json` (private file permissions,
because the symbols show what you hold). Deleting that file only means prices are fetched again.

## For developers

- Core services: `packages/core/src/services/finance/`
  - `analysis.ts` (import validation, monthly totals), `planning.ts` (budgets, scenarios),
    `mappedImport.ts` / `importFile.ts` (CSV/XLSX mapping, host-only parsing),
    `currencyImport.ts` (converting foreign rows), `holdingsImport.ts` (brokerage statements)
  - `edits.ts` — every draft edit, shared by the UI, the proposal tool and approval
  - `proposals.ts` (proposal parsing and card status), `forms.ts` (form text ↔ minor units),
    `exports.ts` (CSV exports), `store.ts` (persistence), `context.ts` (per-turn snapshot binding)
- Markets: `services/finance/markets/`
  - `decimal.ts` (exact decimal maths and rounding to minor units), `symbols.ts` (input
    validation), `ports.ts` and `adapters/` (Twelve Data, Alpha Vantage, Frankfurter),
    `cache.ts`, `service.ts` (validated, cached, shared lookups), `runtime.ts` (host-supplied
    settings and key; disabled until turned on), `portfolio.ts` / `valuation.ts` (valuation),
    `risk.ts` (historical risk), `portfolioRisk.ts` (portfolio risk), `fundamentals.ts`
    (company details) and `requests.ts` (renderer request validation)
  - Holdings edits live in `edits.ts` with the other draft edits.
- Agent: `agent/FinanceAgent.ts`, tools in `tools/finance/` (`finance_market` is given only to
  the Finance agent, never to other modes), role prompt in `prompts/tools/roles/finance.ts`.
- Desktop: `FinancePage` composes `useFinanceWorkspace` (catalog, draft, saves, deletion),
  `useFinancePageState` (panel and import UI state) and `useFinanceProposals` (cards);
  components under `components/finance/` are presentational.
- Desktop: the Portfolio tab is `FinancePortfolio` with `usePortfolioValuation` and
  `useHoldingEditor`; Settings → Market data is `MarketDataSettings` with
  `useMarketDataSettings`. The host routes `finance:portfolio-valuation`,
  `finance:portfolio-risk`, `finance:market-risk`, `finance:fundamentals` and
  `finance:convert-import` are in `main/ipc/financeHandlers.ts`; the key is resolved by
  `DesktopSettingsService.marketDataConfig()`.
- Tests: `pnpm --filter @flexcrew/core test` (finance unit tests under `tests/unit/finance/`,
  market tests under `tests/unit/finance/markets/`, and `tests/finance*.test.ts`) and
  `pnpm --filter @flexcrew/desktop test:finance` (Electron UI smoke test, offline; market
  answers come from recorded fixtures).
