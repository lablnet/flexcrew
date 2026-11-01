/**
 * Pure 5-field cron matcher (`minute hour dom month dow`) supporting `*`, `*\/n`, `a-b`, and `a,b`.
 */
export function matchCronField(field: string, value: number): boolean {
  const trimmed = field.trim();
  if (trimmed === '*') return true;
  for (const part of trimmed.split(',')) {
    const p = part.trim();
    if (!p) continue;
    if (p.startsWith('*/')) {
      const step = Number(p.slice(2));
      if (Number.isInteger(step) && step > 0 && value % step === 0) return true;
      continue;
    }
    if (p.includes('-')) {
      const [startStr, endStr] = p.split('-');
      const start = Number(startStr);
      const end = Number(endStr);
      if (Number.isInteger(start) && Number.isInteger(end) && value >= start && value <= end) return true;
      continue;
    }
    const exact = Number(p);
    if (Number.isInteger(exact) && exact === value) return true;
  }
  return false;
}

export function matchesCron(expr: string, date: Date): boolean {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  const [min, hour, dom, month, dow] = parts;
  return (
    matchCronField(min, date.getUTCMinutes()) &&
    matchCronField(hour, date.getUTCHours()) &&
    matchCronField(dom, date.getUTCDate()) &&
    matchCronField(month, date.getUTCMonth() + 1) &&
    matchCronField(dow, date.getUTCDay())
  );
}
