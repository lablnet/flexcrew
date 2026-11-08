import type { TemplateField, TemplateInput } from './types.js';

/** One field per line as `name = selector` or `name = selector @attr`, e.g. `Link = a.title @href`. */
export function parseFieldLines(text: string): { fields: TemplateField[]; error: string | null } {
  const fields: TemplateField[] = [];
  for (const [index, raw] of text.split('\n').entries()) {
    const line = raw.trim();
    if (!line) continue;
    const eq = line.indexOf('=');
    if (eq < 1) return { fields: [], error: `Line ${index + 1}: write it as  name = selector` };
    const name = line.slice(0, eq).trim();
    const rest = line.slice(eq + 1).trim();
    const at = rest.lastIndexOf(' @');
    const selector = (at >= 0 ? rest.slice(0, at) : rest).trim();
    const attr = at >= 0 ? rest.slice(at + 2).trim() : '';
    if (!name || !selector) return { fields: [], error: `Line ${index + 1}: a name and a selector are both needed` };
    fields.push({ name, selector, ...(attr ? { attr } : {}) });
  }
  return fields.length ? { fields, error: null } : { fields: [], error: 'Add at least one field' };
}

export function buildTemplate(form: { name: string; url: string; rowSelector: string; fieldLines: string; intervalHours: string }): { input: TemplateInput | null; error: string | null } {
  const { fields, error } = parseFieldLines(form.fieldLines);
  if (error) return { input: null, error };
  if (!form.name.trim() || !form.url.trim() || !form.rowSelector.trim()) return { input: null, error: 'Name, page address and row selector are required' };
  const hours = form.intervalHours.trim() ? Number(form.intervalHours) : null;
  if (hours !== null && (!Number.isInteger(hours) || hours < 1 || hours > 168)) return { input: null, error: 'Repeat every 1 to 168 hours, or leave empty to run by hand' };
  return { input: { name: form.name.trim(), url: form.url.trim(), rowSelector: form.rowSelector.trim(), fields, intervalHours: hours }, error: null };
}
