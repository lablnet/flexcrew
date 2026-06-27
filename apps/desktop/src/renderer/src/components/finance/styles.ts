/** Solid accent button; defined whole (not layered on financeButton) so hover contrast holds in every theme. */
export const financePrimaryButton = 'inline-flex items-center justify-center gap-2 rounded-lg border border-transparent bg-indigo-600 px-3 py-2 text-sm text-brand-on hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition';
export const financeButton = 'inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-subtle hover:text-white hover:bg-white/10 disabled:opacity-50 disabled:cursor-not-allowed transition';
export const financeInput = 'w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white placeholder:text-subtle/60 focus:outline-none focus:border-brand/60 disabled:opacity-50';
export const financeCard = 'rounded-xl border border-white/10 bg-surface-card/60 p-5 space-y-4';
export function formatFinanceMoney(currency: string, amount: number): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount / 100);
}
