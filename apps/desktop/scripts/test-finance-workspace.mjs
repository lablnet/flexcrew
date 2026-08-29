/** Offline renderer smoke test using real Finance storage/import/calculation services. */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const desktop = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.versions.electron) {
  const { default: binary } = await import('electron');
  const home = mkdtempSync(join(tmpdir(), 'finance-renderer-'));
  const entry = join(home, 'entry.cjs');
  // Load the ESM harness after ready; awaiting ready at the ESM entry point can deadlock startup.
  writeFileSync(entry, `const { app } = require('electron'); app.setPath('userData', ${JSON.stringify(join(home, 'electron'))}); app.whenReady().then(() => import(${JSON.stringify(import.meta.url)})).catch(error => { console.error(error); app.exit(1); });`);
  const result = spawnSync(binary, [entry], {
    env: { ...process.env, FLEXCREW_HOME: home }, stdio: 'inherit', timeout: 60000,
  });
  if (result.error || result.signal) console.error(result.error ?? `Electron exited with signal ${result.signal}`);
  rmSync(home, { recursive: true, force: true });
  process.exit(result.status ?? 1);
}

const { app, BrowserWindow, ipcMain } = await import('electron');
app.setPath('userData', join(process.env.FLEXCREW_HOME, 'electron'));
await app.whenReady();
const core = (file) => import(pathToFileURL(resolve(desktop, '../../packages/core/dist', file)).href);
const { FinanceStore } = await core('services/finance/store.js');
const { parseFinanceFile } = await core('services/finance/importFile.js');
const { preferencesSchema } = await core('services/settings/preferences.js');
const { FinanceProposeEditTool } = await core('tools/finance/proposeEdit.js');
const { bindFinanceWorkspace, clearFinanceWorkspace, withFinanceContext } = await core('services/finance/context.js');
const { getMarketDataService, setMarketDataConfigResolver } = await core('services/finance/markets/runtime.js');
const { marketOutcome, parsePortfolioRequest, parseRiskRequest, parseSymbolRequest } = await core('services/finance/markets/requests.js');
const { measurePortfolioRisk, valueHoldings } = await core('services/finance/markets/valuation.js');
const { computeRiskMetrics } = await core('services/finance/markets/risk.js');
const { convertImportToCurrency } = await core('services/finance/currencyImport.js');
// Offline: market requests from this process get recorded provider answers, never the network.
const closes = Array.from({ length: 30 }, (_, index) => ({ datetime: `2026-10-${String(index + 1).padStart(2, '0')}`, close: String(340 + (index % 5)) }));
globalThis.fetch = async (url) => {
  // A Grow-style plan: the company profile is included, statistics and earnings are not.
  if (url.includes('/profile')) return { ok: true, status: 200, text: async () => JSON.stringify({ symbol: 'AAPL', name: 'Apple Inc.', sector: 'Technology', industry: 'Consumer Electronics' }) };
  if (url.includes('/statistics') || url.includes('/earnings')) return { ok: true, status: 200, text: async () => JSON.stringify({ code: 403, status: 'error', message: 'Upgrade your plan' }) };
  // EUR to USD daily rates for the mixed-currency import (Friday 2 Jan and Monday 5 Jan 2026).
  if (url.includes('base=EUR') && url.includes('quotes=USD')) return { ok: true, status: 200, text: async () => JSON.stringify([{ date: '2026-01-02', base: 'EUR', quote: 'USD', rate: 1.1 }, { date: '2026-01-05', base: 'EUR', quote: 'USD', rate: 1.2 }]) };
  const body = url.includes('/quote') ? { symbol: 'AAPL', currency: 'USD', datetime: '2026-11-25', close: '355.57999' }
    : url.includes('/time_series') ? { meta: { currency: 'USD' }, values: [...closes].reverse() }
    : [{ date: '2026-11-26', base: 'USD', quote: 'PKR', rate: 276.99 }];
  return { ok: true, status: 200, text: async () => JSON.stringify(body) };
};
let marketEnabled = false;
setMarketDataConfigResolver(() => ({ settings: { enabled: marketEnabled, priceProvider: 'twelvedata' }, apiKey: 'offline-test-key' }));
const store = new FinanceStore();
const state = {
  sessionName: 'cowork-smoke', agentMode: 'cowork', model: 'offline-smoke',
  messages: [], processing: false, projectRoot: process.env.FLEXCREW_HOME,
  coworkProjects: [], deliverables: [], schedules: [], connectedDirs: [],
  workspaceFiles: [], contextFiles: [], todos: [], subagents: [],
  coworkWorkspaceFolder: null, codeWorkspaceFolder: null, designWorkspaceFolder: null,
  permissionMode: 'ask', contextUsage: { used: 0, total: 128000, remaining: 128000, percent: 0 },
  vmStatus: { ready: false, message: 'Offline test' },
};
const win = new BrowserWindow({ width: 1440, height: 1000, show: false,
  webPreferences: { preload: resolve(desktop, 'out/preload/index.cjs'), contextIsolation: true, sandbox: false },
});
win.webContents.on('console-message', (event) => { if (event.level === 'error') console.error(event.message); });
const update = () => { win.webContents.send('agent:state', state); return state; };
ipcMain.handle('agent:init', () => state);
ipcMain.handle('agent:get-state', () => state);
ipcMain.handle('agent:list-sessions', () => []);
ipcMain.handle('agent:list-commands', () => []);
ipcMain.handle('settings:get', () => ({
  revision: 0, providers: [], preferences: preferencesSchema.parse({}), needsSetup: false,
  secureStorage: true, storagePath: process.env.FLEXCREW_HOME, hasProxyPassword: false, hasMarketApiKey: false,
}));
// Same routing as main/ipc/financeHandlers.ts, against the real core market services.
ipcMain.handle('finance:portfolio-valuation', (_event, request) => marketOutcome(() => {
  const { holdings, currency, refresh } = parsePortfolioRequest(request);
  return valueHoldings(getMarketDataService(), holdings, currency, { fresh: refresh });
}));
ipcMain.handle('finance:portfolio-risk', (_event, request) => marketOutcome(() => {
  const { holdings, currency } = parsePortfolioRequest(request);
  return measurePortfolioRisk(getMarketDataService(), holdings, currency);
}));
ipcMain.handle('finance:convert-import', (_event, request) => marketOutcome(() => {
  const service = getMarketDataService();
  return convertImportToCurrency(request.data, request.currency, (currency, base, from, to) => service.fxSeries(currency, base, from, to));
}));
ipcMain.handle('finance:fundamentals', (_event, request) => marketOutcome(() => getMarketDataService().fundamentals(parseSymbolRequest(request))));
ipcMain.handle('finance:market-risk', (_event, request) => marketOutcome(async () => {
  const { symbol, days } = parseRiskRequest(request);
  return computeRiskMetrics(await getMarketDataService().history(symbol, days));
}));
ipcMain.handle('agent:set-mode', (_event, mode) => { state.agentMode = mode; state.sessionName = `${mode}-smoke`; return update(); });
ipcMain.handle('finance:list', () => store.list());
ipcMain.handle('finance:load', (_event, id) => store.load(id));
ipcMain.handle('finance:save', (_event, input) => store.save(input));
ipcMain.handle('finance:delete', (_event, id, revision) => store.delete(id, revision));
let freshSessions = 0;
ipcMain.handle('agent:new-session', (_event, mode) => { freshSessions++; state.agentMode = mode; state.sessionName = mode + '-fresh'; state.messages = []; return update(); });
ipcMain.handle('finance:select', (_event, id) => { state.sessionName = `finance-${id}`; state.agentMode = 'finance'; return update(); });
// The next file the import picker returns: a bank export, or a brokerage positions statement.
let nextPick = 'bank';
const pickFiles = {
  positions: ['positions.csv', 'Symbol,Shares,Total Cost,Currency\nMSFT,3,900.00,USD\nMSFT,1,"1,310.00",USD\n,Cash,500,USD'],
  mixed: ['travel.csv', 'Date,Description,Amount,Currency\n2026-01-02,US client,1000.00,USD\n2026-01-03,Berlin hotel,-100.00,EUR'],
  bank: ['bank.csv', 'Posted Date,Memo,Value\n2026-03-01,Client,1000\n2026-03-02,Hosting,-100'],
};
ipcMain.handle('finance:pick-import', () => parseFinanceFile(pickFiles[nextPick][0], new TextEncoder().encode(pickFiles[nextPick][1])));
let asked = false;
ipcMain.handle('finance:ask', (_event, id, revision) => { const saved = store.load(id); if (saved.revision !== revision) throw new Error('Stale revision'); asked = true; return state; });
const evaluate = (code) => win.webContents.executeJavaScript(code);
async function waitFor(code, message) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (await evaluate(code)) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error(message);
}
async function click(text) {
  const name = JSON.stringify(text);
  const button = `Array.from(document.querySelectorAll('button')).find(b => (b.getAttribute('aria-label') === ${name} || b.textContent.trim() === ${name}) && !b.disabled)`;
  // Find and click in one evaluation; React may re-render between separate lookups.
  await waitFor(`(() => { const button = ${button}; if (!button) return false; button.click(); return true; })()`, `Button unavailable: ${text}`);
  console.log(`  clicked: ${text}`);
}
async function choose(label, value) {
  const find = `Array.from(document.querySelectorAll('label')).find(l => l.offsetParent !== null && l.querySelector('span')?.textContent.trim() === ${JSON.stringify(label)})`;
  await waitFor(`(() => { const label = ${find}; return label && label.querySelector('select') && !label.querySelector('select').disabled; })()`, `Select unavailable: ${label}`);
  await evaluate(`(() => { const select = (${find}).querySelector('select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${JSON.stringify(value)}); select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
}
async function input(label, value) {
  // Only visible fields: hidden tab panels contain inputs with the same labels.
  const find = `Array.from(document.querySelectorAll('label')).find(l => l.offsetParent !== null && l.querySelector('span')?.textContent.trim() === ${JSON.stringify(label)})`;
  await waitFor(`(() => { const label = ${find}; return label && !label.querySelector('input,textarea')?.disabled; })()`, `Input unavailable: ${label}`);
  await evaluate(`(() => { const label = ${find}; const input = label.querySelector('input,textarea'); const prototype = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
}
try {
  await win.loadFile(resolve(desktop, 'out/renderer/index.html'));
  await click('Finance');
  await click('Explore sample business');
  await click('Save workspace');
  await waitFor(`document.body.innerText.includes('Saved revision 1')`, 'Workspace did not save');
  await click('Budgets');
  await input('Category', 'Payroll');
  await input('Monthly limit', '8000');
  await click('Set budget');
  await click('Scenarios');
  await input('Starting cash', '10000');
  await click('Add scenario');
  await click('Save workspace');
  await waitFor(`document.body.innerText.includes('Saved revision 2')`, 'Plans did not save');
  await waitFor(`['Budget Guard', 'What-if Studio'].every(title => Array.from(document.querySelectorAll('h2')).filter(h => h.textContent === title).length === 1)`, 'Planning panels were duplicated');
  const saved = store.list()[0];
  if (store.load(saved.id).budgets.length !== 1 || store.load(saved.id).scenarios.length !== 1) throw new Error('Planning data missing');
  await click('Why did spending change in the latest month?');
  await waitFor(`Array.from(document.querySelectorAll('button')).some(b => b.getAttribute('aria-label') === 'Why did spending change in the latest month?' && !b.disabled)`, 'Finance question did not finish');
  if (!asked) throw new Error('Ask Finance did not invoke the agent endpoint');
  await win.reload();
  await click('Finance');
  await waitFor(`document.body.innerText.includes('Saved revision 2')`, 'Workspace did not restore after reload');

  // Records: add, correct, and delete transactions in the draft, then persist them.
  await click('Records');
  await click('Add transaction');
  await input('Date', '2026-02-25');
  await input('Category', 'Office');
  await input('Amount (USD)', '450.00');
  await input('Description', 'Office chairs');
  await click('Save to draft');
  await waitFor(`document.body.innerText.includes('Office chairs')`, 'Added transaction missing from draft');
  await click('Edit row 6');
  await input('Amount (USD)', '9000.00');
  await click('Update draft');
  await click('Delete row 7');
  // Deleting a transaction asks first and changes nothing until confirmed.
  await waitFor(`!!document.querySelector('[role="dialog"]') && document.body.innerText.includes('Delete this transaction?')`, 'Row delete confirmation did not open');
  await click('Cancel');
  await waitFor(`!document.querySelector('[role="dialog"]') && !!document.querySelector('[aria-label="Delete row 7"]')`, 'Cancelling the confirmation removed the row');
  await click('Delete row 7');
  await waitFor(`!!document.querySelector('[role="dialog"]')`, 'Row delete confirmation did not reopen');
  await click('Delete transaction');
  await click('Save workspace');
  await waitFor(`document.body.innerText.includes('Saved revision 3')`, 'Record edits did not save');
  const afterRecords = store.load(saved.id).data.records;
  const amounts = Object.fromEntries(afterRecords.map((record) => [record.sourceRow, record.amount]));
  if (amounts[8] !== 45000 || amounts[6] !== 900000 || 7 in amounts) throw new Error(`Record edits not persisted: ${JSON.stringify(amounts)}`);

  // Portfolio: holdings are draft edits; prices load only once market data is turned on.
  await click('Portfolio');
  await click('Add holding');
  await input('Symbol', 'aapl');
  await input('Quantity', '2');
  await choose('Trades in', 'USD');
  await input('Total paid (optional)', '600.00');
  await click('Save to draft');
  await waitFor(`document.body.innerText.includes('AAPL') && document.body.innerText.includes('Live market data is turned off')`, 'Portfolio did not explain that market data is off');
  await click('Open market data settings');
  await waitFor(`document.body.innerText.includes('Use live market data') && document.body.innerText.includes('Exchange rates only')`, 'Market data settings did not open');
  await click('Back to app');
  // Visiting Settings must not throw away the unsaved holding.
  await waitFor(`document.body.innerText.includes('AAPL') && document.body.innerText.includes('Unsaved changes')`, 'Opening Settings discarded the Finance draft');
  marketEnabled = true;
  await click('Refresh prices');
  // 2 × 355.57999 = 711.16 USD; cost 600.00, so the gain is 111.16.
  await waitFor(`document.body.innerText.includes('711.16') && document.body.innerText.includes('111.16') && document.body.innerText.includes('Prices: Twelve Data, as of 2026-11-25')`, 'Portfolio was not valued');
  await click('Show risk');
  await waitFor(`document.body.innerText.includes('Largest fall:') && document.body.innerText.includes('Volatility (annualized):')`, 'Risk figures did not load');
  await click('Company details');
  await waitFor(`document.body.innerText.includes('Technology · Consumer Electronics') && document.body.innerText.includes('Key statistics is not included in your plan.')`, 'Company details did not load');
  await click('Measure portfolio');
  await waitFor(`!!document.querySelector('[aria-label="Portfolio value over time"]') && document.body.innerText.includes('trading days') && document.body.innerText.includes('not your actual past performance')`, 'Portfolio risk did not load');
  await click('Save workspace');
  await waitFor(`document.body.innerText.includes('Saved revision 4')`, 'Holdings did not save');
  const savedHoldings = store.load(saved.id).holdings ?? [];
  if (savedHoldings.length !== 1 || savedHoldings[0].symbol !== 'AAPL' || savedHoldings[0].quantity !== '2' || savedHoldings[0].costBasis !== 60000) {
    throw new Error(`Holding not persisted: ${JSON.stringify(savedHoldings)}`);
  }

  // Agent proposals: real tool output rendered as cards, approved into the draft, then saved.
  bindFinanceWorkspace(`finance-${saved.id}`, store.load(saved.id));
  const propose = (args) => withFinanceContext(`finance-${saved.id}`, () => new FinanceProposeEditTool()._call(args));
  const budgetProposal = await propose({ type: 'update_budget', description: 'Cap January payroll', budget: { category: 'Payroll', month: '2026-01', amount: 700000 } });
  const holdingProposal = await propose({ type: 'update_holding', description: 'Bought one more share', holdingId: savedHoldings[0].id, holding: { symbol: 'AAPL', quantity: '3', currency: 'USD', costBasis: 95000 } });
  const scenarioProposal = await propose({ type: 'add_scenario', description: 'Hire an engineer', scenario: { name: 'Hire', startingCash: 2000000, monthlyIncome: 1400000, monthlyExpenses: 900000, additionalMonthlyCost: 600000, incomeChangePercent: 0, oneTimeCost: 0 } });
  clearFinanceWorkspace(`finance-${saved.id}`);
  const now = new Date().toISOString();
  state.messages = [
    { id: 'u1', role: 'user', content: 'Cap payroll and model a hire', timestamp: now },
    { id: 'a1', role: 'activity', content: 'finance_propose_edit', timestamp: now },
    { id: 't1', role: 'tool', kind: 'output', meta: 'finance_propose_edit', content: budgetProposal, timestamp: now },
    { id: 'a2', role: 'activity', content: 'finance_propose_edit', timestamp: now },
    { id: 't2', role: 'tool', kind: 'output', meta: 'finance_propose_edit', content: scenarioProposal, timestamp: now },
    { id: 'a3', role: 'activity', content: 'finance_propose_edit', timestamp: now },
    { id: 't3', role: 'tool', kind: 'output', meta: 'finance_propose_edit', content: holdingProposal, timestamp: now },
  ];
  update();
  await waitFor(`document.body.innerText.includes('Proposed Budget Update') && document.body.innerText.includes('Proposed Scenario') && document.body.innerText.includes('Runway') && document.body.innerText.includes('Proposed Holding Correction')`, 'Proposal cards did not render');
  const count = (text) => `document.body.innerText.split(${JSON.stringify(text)}).length - 1`;
  const approveButtons = `Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim() === 'Approve & Apply' && !b.disabled).length`;
  await click('Approve & Apply');
  await click('Approve & Apply');
  await click('Approve & Apply');
  await waitFor(`${count('Applied to Draft')} === 3`, 'Proposals were not applied');
  // Regression: discarding the draft must make applied cards approvable again, not leave them stuck.
  await click('Discard draft');
  await waitFor(`${count('Applied to Draft')} === 0 && ${approveButtons} === 3`, 'Discarding the draft left proposal cards stuck as applied');
  await click('Approve & Apply');
  await click('Approve & Apply');
  await click('Approve & Apply');
  await waitFor(`${count('Applied to Draft')} === 3`, 'Proposals were not re-applied');
  await click('Save workspace');
  await waitFor(`document.body.innerText.includes('Saved revision 5')`, 'Approved proposals did not save');
  const savedBadges = `Array.from(document.querySelectorAll('span')).filter(s => s.textContent.trim() === 'Saved').length`;
  await waitFor(`${savedBadges} === 3 && ${approveButtons} === 0`, 'Saved proposals did not show as saved');
  const afterProposals = store.load(saved.id);
  const payroll = afterProposals.budgets.filter((budget) => budget.category === 'Payroll').map((budget) => `${budget.month}:${budget.amount}`).sort();
  if (payroll.join() !== '2026-01:700000,2026-02:800000') throw new Error(`Budget proposal changed other months: ${payroll}`);
  if (afterProposals.scenarios.length !== 2) throw new Error('Approved scenario was not saved');
  if (afterProposals.holdings?.[0]?.quantity !== '3' || afterProposals.holdings[0].costBasis !== 95000) throw new Error('Approved holding correction was not saved');

  // Brokerage statement: lots of the same symbol are added together; other holdings are kept.
  await click('Portfolio');
  nextPick = 'positions';
  await click('Import statement…');
  await waitFor(`!!document.querySelector('[aria-label="Map statement columns"]') && document.body.innerText.includes('1 position, lots added together for MSFT, 1 row skipped.')`, 'Statement mapping did not show the positions');
  await click('Add to draft');
  await click('Save workspace');
  await waitFor(`document.body.innerText.includes('Saved revision 6')`, 'Imported holdings did not save');
  nextPick = 'bank';
  const afterStatement = store.load(saved.id).holdings ?? [];
  const msft = afterStatement.find((holding) => holding.symbol === 'MSFT');
  if (afterStatement.length !== 2 || msft?.quantity !== '4' || msft.costBasis !== 221000) throw new Error(`Statement import not saved as expected: ${JSON.stringify(afterStatement)}`);

  // Deletion requires confirmation and leaves Finance usable for a new import.
  await click('Select finance workspace');
  await click('Delete workspace…');
  await waitFor(`!!document.querySelector('[role="dialog"]')`, 'Delete confirmation did not open');
  await click('Delete workspace');
  await waitFor(`!document.querySelector('[role="dialog"]')`, 'Delete dialog did not close');
  if (store.list().length !== 0) throw new Error('Workspace was not deleted');
  await waitFor(`!document.body.innerText.includes('Proposed Budget Update') && document.body.innerText.includes('Explore sample business')`, 'Deleted workspace or its proposals still shown');
  if (freshSessions !== 1) throw new Error('Deleting the last workspace did not start a fresh Finance conversation');

  // Mixed currencies: the EUR row is converted to USD at the rate published for its date.
  nextPick = 'mixed';
  await click('Import CSV / XLSX');
  await waitFor(`document.body.innerText.includes('USD, EUR') && document.body.innerText.includes('will be converted to USD')`, 'Mixed currencies were not offered for conversion');
  await click('Convert and use mapped data');
  await waitFor(`document.body.innerText.includes('travel.csv') && document.body.innerText.includes('Unsaved changes')`, 'Converted import did not create a draft');
  await click('Save workspace');
  await waitFor(`document.body.innerText.includes('Saved revision 1')`, 'Converted import did not save');
  const travel = store.list().find((entry) => entry.name.startsWith('travel'));
  const hotel = store.load(travel.id).data.records.find((record) => record.description === 'Berlin hotel');
  // Saturday 3 Jan uses Friday's rate: 100.00 EUR × 1.10 = 110.00 USD.
  if (hotel?.amount !== 11000 || hotel.original?.currency !== 'EUR' || hotel.original.rateDate !== '2026-01-02') throw new Error(`Converted transaction not saved as expected: ${JSON.stringify(hotel)}`);
  await click('Records');
  await waitFor(`document.body.innerText.includes('100.00 EUR at 1.1 (2026-01-02)')`, 'Records did not show the original amount');
  nextPick = 'bank';

  await click('Import CSV / XLSX');
  await click('Use mapped data');
  await waitFor(`document.body.innerText.includes('bank.csv') && document.body.innerText.includes('Unsaved changes')`, 'Mapped import did not create a draft');
  console.log('Finance renderer smoke passed: save/restore, budgets, scenarios, record add/edit/delete, portfolio holdings, valuation, risk and statement import, agent proposal approval, workspace deletion, mapped and multi-currency import, and Ask Finance dispatch.');
  app.exit(0);
} catch (error) {
  console.error(error);
  console.error(await evaluate(`JSON.stringify({ buttons: Array.from(document.querySelectorAll("button")).map(b => (b.getAttribute("aria-label") || b.textContent.trim()).slice(0,40) + (b.disabled ? " [disabled]" : "")).filter(Boolean), body: document.body.innerText.slice(0, 1500), alerts: Array.from(document.querySelectorAll('[role="alert"],[role="status"]')).map(e => e.textContent) })`));
  app.exit(1);
}
