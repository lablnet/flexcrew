export interface HoldingInput {
  id: string;
  shares: number;
  price: number;
  avgCost: number;
  currency: string;
}

export interface HoldingValue<T extends HoldingInput> {
  holding: T;
  /** Null when the holding could not be converted to the base currency. */
  valueBase: number | null;
  costBase: number | null;
  gainBase: number | null;
  gainPct: number | null;
}

export interface PortfolioTotals<T extends HoldingInput> {
  rows: Array<HoldingValue<T>>;
  totals: { value: number; cost: number; gain: number; gainPct: number };
  /** Holdings left out of the totals because no exchange rate is known for their currency. */
  notConverted: T[];
}

/**
 * Converts `amount` to the base currency. Rates are "units of currency per 1 base".
 * Returns null when no rate is known: a guessed rate would silently misstate the portfolio.
 */
export function convertToBase(amount: number, currency: string, base: string, rates: Record<string, number> | null): number | null {
  if (currency === base) return amount;
  const rate = rates?.[currency];
  return rate && Number.isFinite(rate) && rate > 0 ? amount / rate : null;
}

/** Values every holding in the base currency; unconvertible holdings are excluded from the totals and listed. */
export function computePortfolio<T extends HoldingInput>(holdings: readonly T[], base: string, rates: Record<string, number> | null): PortfolioTotals<T> {
  const rows = holdings.map((holding): HoldingValue<T> => {
    const valueBase = convertToBase(holding.shares * holding.price, holding.currency, base, rates);
    const costBase = convertToBase(holding.shares * holding.avgCost, holding.currency, base, rates);
    if (valueBase === null || costBase === null) return { holding, valueBase: null, costBase: null, gainBase: null, gainPct: null };
    const gainBase = valueBase - costBase;
    return { holding, valueBase, costBase, gainBase, gainPct: costBase > 0 ? (gainBase / costBase) * 100 : 0 };
  });
  let value = 0;
  let cost = 0;
  for (const r of rows) {
    if (r.valueBase !== null && r.costBase !== null) { value += r.valueBase; cost += r.costBase; }
  }
  const gain = value - cost;
  return {
    rows,
    totals: { value, cost, gain, gainPct: cost > 0 ? (gain / cost) * 100 : 0 },
    notConverted: rows.filter((r) => r.valueBase === null).map((r) => r.holding),
  };
}
