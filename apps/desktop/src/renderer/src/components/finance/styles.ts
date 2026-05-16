export const financeButton = 'inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-50 disabled:cursor-not-allowed';
export const financeInput = 'w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white disabled:opacity-50';
export const financeCard = 'rounded-xl border border-white/10 bg-white/[0.02] p-5 space-y-4';
export function formatFinanceMoney(currency: string, amount: number): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount / 100);
}
