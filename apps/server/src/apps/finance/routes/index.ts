import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { ApiError } from '../../../core/errors/ApiError.js';
import { fetchFxRates, refreshPrices } from '../service/financeService.js';
import { fetchHistory, stooqSymbol } from '../service/marketData.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';

interface HoldingRow {
  id: string;
  symbol: string;
  shares: number;
  avg_cost: number;
  price: number;
  currency: string;
  created_at: Date | string;
  updated_at: Date | string;
}

const toWire = (r: HoldingRow) => ({
  id: r.id,
  symbol: r.symbol,
  shares: Number(r.shares),
  avgCost: Number(r.avg_cost),
  price: Number(r.price),
  currency: r.currency,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
});

const idParams = z.object({ id: z.uuid() });
const createBody = z.object({
  symbol: z.string().trim().min(1).max(32).transform((s) => s.toUpperCase()),
  shares: z.number().finite().min(0),
  avgCost: z.number().finite().min(0),
  price: z.number().finite().min(0),
  currency: z.string().trim().length(3).transform((s) => s.toUpperCase()).default('USD'),
});
const fxQuery = z.object({
  base: z.enum(['USD', 'EUR', 'GBP']).default('USD'),
});

/** Portfolio holdings CRUD and server-side Frankfurter FX rates (`/api/finance`). */
export function createFinanceRouter(container: Container): Router {
  const { db } = container;
  const router = Router();

  router.get('/holdings', async (req, res) => {
    const rows = await db.query<HoldingRow>(
      `select id, symbol, shares, avg_cost, price, currency, created_at, updated_at from public.finance_holdings where user_id = $1 order by symbol asc limit 500`,
      [currentUser(req).id],
    );
    res.json({ holdings: rows.map(toWire) });
  });

  router.post('/holdings', validateZod({ body: createBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof createBody>>(req);
    const [row] = await db.query<HoldingRow>(
      `insert into public.finance_holdings (user_id, symbol, shares, avg_cost, price, currency)
       values ($1, $2, $3, $4, $5, $6)
       returning id, symbol, shares, avg_cost, price, currency, created_at, updated_at`,
      [currentUser(req).id, body.symbol, body.shares, body.avgCost, body.price, body.currency],
    );
    res.status(201).json(toWire(row));
  });

  router.delete('/holdings/:id', validateZod({ params: idParams }), async (req, res) => {
    const { params } = getValidated<z.infer<typeof idParams>>(req);
    const rows = await db.query<{ id: string }>(
      `delete from public.finance_holdings where id = $1 and user_id = $2 returning id`,
      [params.id, currentUser(req).id],
    );
    if (rows.length === 0) throw ApiError.notFound('Holding not found');
    res.status(204).end();
  });

  router.get('/fx', validateZod({ query: fxQuery }), async (req, res) => {
    const { query } = getValidated<unknown, z.infer<typeof fxQuery>>(req);
    res.json(await fetchFxRates(fetch, query.base));
  });

  const historyQuery = z.object({ symbol: z.string().trim().min(1).max(15), days: z.coerce.number().int().min(2).max(1000).default(260) });
  router.get('/history', validateZod({ query: historyQuery }), async (req, res) => {
    const { query } = getValidated<unknown, z.infer<typeof historyQuery>>(req);
    if (!stooqSymbol(query.symbol)) throw ApiError.badRequest('That does not look like a ticker symbol');
    const candles = await fetchHistory(fetch, query.symbol, query.days).catch(() => []);
    res.json({ symbol: query.symbol.toUpperCase(), candles });
  });

  // Sets each holding's price to the latest close where the source knows the symbol in the holding's own currency; others are left alone.
  router.post('/holdings/refresh-prices', async (req, res) => {
    const userId = currentUser(req).id;
    const rows = await db.query<HoldingRow>(`select id, symbol, shares, avg_cost, price, currency, created_at, updated_at from public.finance_holdings where user_id = $1 limit 100`, [userId]);
    const missing = await refreshPrices({
      holdings: (id) => db.query<{ id: string; symbol: string; currency: string }>(`select id, symbol, currency from public.finance_holdings where user_id = $1 limit 100`, [id]),
      setPrice: async (id, holdingId, price) => { await db.query(`update public.finance_holdings set price = $3, updated_at = now() where id = $1 and user_id = $2`, [holdingId, id, price]); },
    }, fetch, userId);
    const updated = await db.query<HoldingRow>(`select id, symbol, shares, avg_cost, price, currency, created_at, updated_at from public.finance_holdings where user_id = $1 order by symbol asc limit 500`, [userId]);
    res.json({ holdings: updated.map(toWire), missing });
  });

  return router;
}
