export function normalizeToolName(name: unknown): string {
  if (typeof name === 'string' && name.trim()) return name;
  if (name && typeof name === 'object' && 'name' in name) {
    const nested = (name as { name?: unknown }).name;
    if (typeof nested === 'string' && nested.trim()) return nested;
  }
  return 'tool';
}

export function normalizeToolInput(input: unknown): Record<string, unknown> {
  let value = input;

  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  const obj = value as Record<string, unknown>;
  if (obj.args && typeof obj.args === 'object' && !Array.isArray(obj.args)) {
    return obj.args as Record<string, unknown>;
  }

  return obj;
}

export function toolInputLabel(input: unknown): string {
  const args = normalizeToolInput(input);
  const candidates = ['path', 'command', 'query', 'instruction', 'file_path', 'pattern'];
  for (const key of candidates) {
    const val = args[key];
    if (typeof val === 'string' && val.trim()) return val;
  }
  return '';
}

export function normalizeToolResult(output: unknown): string {
  if (output == null) return '';

  if (typeof output === 'string') return output;

  if (typeof output === 'object') {
    const obj = output as Record<string, unknown>;

    if (typeof obj.content === 'string') return obj.content;

    if (Array.isArray(obj.content)) {
      return obj.content
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object' && typeof (part as { text?: string }).text === 'string') {
            return (part as { text: string }).text;
          }
          return '';
        })
        .join('');
    }

    if (typeof obj.text === 'string') return obj.text;
    if (typeof obj.output === 'string') return obj.output;

    try {
      return JSON.stringify(output);
    } catch {
      return '[unserializable tool result]';
    }
  }

  return String(output);
}

export function isEditToolName(name: string): boolean {
  return (
    name === 'write_file'
    || name === 'edit_file'
    || name === 'apply_proposed_edit'
    || name === 'apply_search_replace'
    || name === 'propose_edit'
  );
}

export function shouldShowFileDiff(toolName: string, content: string): boolean {
  if (!content || content === '[object Object]') return false;
  if (isEditToolName(toolName)) return true;
  const triggers = ['Edited', 'Wrote', '[OK]', '```diff', 'edit_file', 'write_file', 'diff'];
  return triggers.some((t) => content.includes(t) || toolName.includes(t));
}