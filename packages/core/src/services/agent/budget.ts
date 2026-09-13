export class BudgetTracker {
  spentUsd = 0;
  inputTokens = 0;
  outputTokens = 0;

  addEstimate(inputTokens: number, outputTokens: number, model: string): void {
    this.inputTokens += inputTokens;
    this.outputTokens += outputTokens;
    this.spentUsd += estimateCostUsd(inputTokens, outputTokens, model);
  }

  isOverBudget(limitUsd?: number): boolean {
    if (!limitUsd || limitUsd <= 0) return false;
    return this.spentUsd >= limitUsd;
  }

  summary(): string {
    return `$${this.spentUsd.toFixed(4)} (${this.inputTokens.toLocaleString()} in / ${this.outputTokens.toLocaleString()} out tokens)`;
  }
}

/** Rough cost of a model call from its token counts (estimate; real prices vary by provider and plan). */
export function estimateCostUsd(input: number, output: number, model: string): number {
  const m = model.toLowerCase();
  // Rough blended $/1M tokens (input, output)
  let inRate = 3;
  let outRate = 15;
  if (m.includes('haiku') || m.includes('mini') || m.includes('ollama')) {
    inRate = 0.5;
    outRate = 1.5;
  } else if (m.includes('opus') || m.includes('o1') || m.includes('gpt-4')) {
    inRate = 15;
    outRate = 60;
  }
  return (input / 1_000_000) * inRate + (output / 1_000_000) * outRate;
}