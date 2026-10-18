import { dialog, type IpcMainInvokeEvent } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { getFinanceStore } from '@flexcrew/core/services/finance/store.js';
import { parseFinanceFile } from '@flexcrew/core/services/finance/importFile.js';
import { clearFinanceWorkspace } from '@flexcrew/core/services/finance/context.js';
import { getMarketDataService } from '@flexcrew/core/services/finance/markets/runtime.js';
import { marketOutcome, parsePortfolioRequest, parseRiskRequest, parseSymbolRequest } from '@flexcrew/core/services/finance/markets/requests.js';
import { computeRiskMetrics } from '@flexcrew/core/services/finance/markets/risk.js';
import { measurePortfolioRisk, valueHoldings } from '@flexcrew/core/services/finance/markets/valuation.js';
import { convertImportToCurrency } from '@flexcrew/core/services/finance/currencyImport.js';
import type { MixedCashImport } from '@flexcrew/core/services/finance/analysis.js';
import type { FinanceWorkspaceInput } from '@flexcrew/core/types/finance.js';
import { parentFromEvent } from '../dialogUtils.js';

type Handle = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void;

/** Finance IPC is transport only; storage, validation and calculations belong to core. */
export function registerFinanceHandlers(handle: Handle, isBusy: () => boolean): void {
  handle('finance:list', () => getFinanceStore().list());
  handle('finance:load', (_event, id: unknown) => {
    if (typeof id !== 'string' || !id || id.length > 128) throw new Error('Invalid workspace id.');
    return getFinanceStore().load(id);
  });
  handle('finance:save', (_event, input: unknown) => {
    if (!input || typeof input !== 'object') throw new Error('Invalid workspace save payload.');
    if (isBusy()) throw new Error('Wait for the agent to finish before saving workspace changes.');
    return getFinanceStore().save(input as FinanceWorkspaceInput);
  });
  handle('finance:delete', (_event, id: string, revision: number) => {
    // Renderer input is untrusted: reject malformed values before any disk lock is taken.
    if (typeof id !== 'string' || !Number.isSafeInteger(revision) || revision < 1) throw new Error('Invalid workspace delete request.');
    if (isBusy()) throw new Error('Wait for the agent to finish before deleting a workspace.');
    getFinanceStore().delete(id, revision);
    // Defensive: bindings normally exist only during a turn, which isBusy() already excludes.
    clearFinanceWorkspace(`finance-${id}`);
  });
  // Market lookups are read-only and work on the open draft, so they are allowed while the agent runs.
  // Core validates the renderer's request and returns an outcome the Portfolio tab can branch on.
  handle('finance:portfolio-valuation', (_event, request: unknown) =>
    marketOutcome(() => {
      const { holdings, currency, refresh } = parsePortfolioRequest(request);
      return valueHoldings(getMarketDataService(), holdings, currency, { fresh: refresh });
    }));
  handle('finance:portfolio-risk', (_event, request: unknown) =>
    marketOutcome(() => {
      const { holdings, currency } = parsePortfolioRequest(request);
      return measurePortfolioRisk(getMarketDataService(), holdings, currency);
    }));
  // Converting an import's foreign rows needs dated exchange rates; core re-validates every row.
  handle('finance:convert-import', (_event, request: { data?: MixedCashImport; currency?: unknown }) =>
    marketOutcome(() => {
      if (!request || typeof request.currency !== 'string' || !request.data) throw new Error('Invalid conversion request.');
      const service = getMarketDataService();
      return convertImportToCurrency(request.data, request.currency, (currency, base, from, to) => service.fxSeries(currency, base, from, to));
    }));
  handle('finance:fundamentals', (_event, request: unknown) =>
    marketOutcome(() => getMarketDataService().fundamentals(parseSymbolRequest(request))));
  handle('finance:market-risk', (_event, request: unknown) =>
    marketOutcome(async () => {
      const { symbol, days } = parseRiskRequest(request);
      return computeRiskMetrics(await getMarketDataService().history(symbol, days));
    }));
  handle('finance:pick-import', async (event) => {
    const parent = parentFromEvent(event);
    const options = { title: 'Import Finance data', properties: ['openFile'] as Array<'openFile'>, filters: [{ name: 'Finance data', extensions: ['csv', 'xlsx'] }] };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    const file = result.filePaths[0];
    if (result.canceled || !file) return null;
    if ((await stat(file)).size > 5_000_000) throw new Error('Choose a file smaller than 5 MB.');
    return parseFinanceFile(basename(file), await readFile(file));
  });
}
