import { AsyncLocalStorage } from 'node:async_hooks';
import { protectSkillText } from './SkillProtection.js';

// Weak ownership prevents retired agents from keeping private documents alive. No disk serialization.
const documents = new WeakMap<object, Map<string, Map<string, string>>>();
const current = new AsyncLocalStorage<Map<string, string>>();
const MAX_CONTEXT_CHARS = 2_000_000;

export function withPrivateSkillContext<T>(owner: object, session: string, action: () => Promise<T>): Promise<T> {
  let sessions = documents.get(owner);
  if (!sessions) { sessions = new Map(); documents.set(owner, sessions); }
  let files = sessions.get(session);
  if (!files) { files = new Map(); sessions.set(session, files); }
  return current.run(files, action);
}

/** Return a receipt to the tool; only the prompt adapter may retrieve the actual instructions. */
export function retainPrivateSkillDocument(key: string, content: string): boolean {
  const files = current.getStore();
  if (!files) return false;
  const size = [...files.entries()].reduce((sum, [name, text]) => sum + (name === key ? 0 : text.length), 0);
  if (size + content.length > MAX_CONTEXT_CHARS) return false;
  protectSkillText(content);
  files.set(key, content);
  return true;
}

export function getPrivateSkillInstructions(): string {
  return [...(current.getStore()?.values() ?? [])].join('\n\n');
}
