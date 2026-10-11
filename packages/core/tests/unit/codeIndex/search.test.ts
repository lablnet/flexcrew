import { afterEach, describe, expect, it } from 'vitest';
import { unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { cleanupKits, kit, realParser } from './kit.js';

afterEach(cleanupKits);

const OLD = 60;
async function project(files: Record<string, string>) {
  const k = kit({ parse: realParser() });
  for (const [path, text] of Object.entries(files)) k.write(path, text, OLD);
  return k;
}

describe('searching by name', () => {
  it('finds a name written in any naming style, whole or in part', async () => {
    const k = await project({ 'queue.ts': 'export function pauseQueue() {}\nexport function pause_queue() {}\nexport class MessageQueue {}', 'q.py': 'def pause_queue():\n    return 1' });
    for (const query of ['pauseQueue', 'pause_queue', 'PauseQueue', 'PAUSE_QUEUE', 'pausequeue']) {
      expect((await k.service.search(query)).map(symbol => symbol.name).sort()).toEqual(['pauseQueue', 'pause_queue', 'pause_queue']);
    }
    expect((await k.service.search('essageQue')).map(symbol => symbol.name)).toEqual(['MessageQueue']);
    expect((await k.service.search('MESSAGEQUEUE')).map(symbol => symbol.name)).toEqual(['MessageQueue']);
  });

  it('does not offer part of a name for a whole name that does not exist', async () => {
    const k = await project({ 'a.ts': 'export function newName() {}\nexport function codeFor() {}' });
    expect(await k.service.search('oldName')).toEqual([]);
    expect(await k.service.search('privateCode')).toEqual([]);
  });

  it('treats separate words as separate terms, and relaxes to any word when none has them all', async () => {
    const k = await project({ 'billing/invoice.ts': 'export function totalDue() {}', 'queue.ts': 'export function pauseQueue() {}' });
    expect((await k.service.search('billing total')).map(symbol => symbol.name)).toEqual(['totalDue']);
    expect((await k.service.search('queue total')).map(symbol => symbol.name).sort()).toEqual(['pauseQueue', 'totalDue']);
    expect(await k.service.search('queue totalx')).toHaveLength(1);
    expect(await k.service.search('   ')).toEqual([]);
  });

  it('finds a member by its container and name', async () => {
    const k = await project({ 'a.ts': 'export class User { name = ""; run() {} }\nexport class Job { run() {} }' });
    expect((await k.service.search('User.name')).map(symbol => symbol.qualifiedName)).toEqual(['User.name']);
    expect((await k.service.search('Job.run')).map(symbol => symbol.qualifiedName)).toEqual(['Job.run']);
    expect((await k.service.search('run')).map(symbol => symbol.qualifiedName).sort()).toEqual(['Job.run', 'User.run']);
  });

  it('ranks the exact name first, definitions and exported names ahead, and tests last', async () => {
    const k = await project({
      'src/queue.ts': 'export function queue() {}\nexport function queueLength() {}\nfunction queueInternal() {}\nexport const deepQueue = 1;',
      'src/queue.test.ts': 'export function queueTest() {}',
    });
    expect((await k.service.search('queue')).map(symbol => symbol.name)).toEqual(['queue', 'queueLength', 'queueInternal', 'queueTest', 'deepQueue']);
  });

  it('narrows by kind, language, folder and visibility', async () => {
    const k = await project({
      'src/billing/invoice.ts': 'export class Invoice {}\nexport function invoiceTotal() {}\nfunction invoiceHelper() {}',
      'tools/invoice.py': 'class InvoicePrinter:\n    pass\n\ndef invoice_total():\n    return 1\n\ndef _invoice_cache():\n    return 2',
    });
    const names = async (filters: Parameters<typeof k.service.search>[2]) => (await k.service.search('invoice', 30, filters)).map(symbol => symbol.name).sort();
    expect(await names({})).toEqual(['Invoice', 'InvoicePrinter', '_invoice_cache', 'invoiceHelper', 'invoiceTotal', 'invoice_total']);
    expect(await names({ categories: ['class'] })).toEqual(['Invoice', 'InvoicePrinter']);
    expect(await names({ languages: ['python'] })).toEqual(['InvoicePrinter', '_invoice_cache', 'invoice_total']);
    expect(await names({ pathPrefix: 'src' })).toEqual(['Invoice', 'invoiceHelper', 'invoiceTotal']);
    expect(await names({ exportedOnly: true })).toEqual(['Invoice', 'InvoicePrinter', 'invoiceTotal', 'invoice_total']);
    expect(await names({ categories: ['function'], languages: ['typescript'], exportedOnly: true })).toEqual(['invoiceTotal']);
  });
});

describe('ids that outlive edits', () => {
  it('stay valid when the body changes and the declaration moves, and read the new source', async () => {
    const k = await project({ 'a.ts': 'export function alpha() { return 1; }\nexport function beta() { return 2; }' });
    const [alpha] = await k.service.search('alpha');
    expect((await k.service.source(alpha!.id)).source).toContain('return 1');
    k.write('a.ts', '// a comment that shifts everything\nconst unrelated = 0;\nexport function beta() { return 2; }\nexport function alpha() { return 3; }');
    const after = await k.service.source(alpha!.id);
    expect(after.source).toBe('export function alpha() { return 3; }');
    expect(after.symbol).toMatchObject({ id: alpha!.id, line: 4 });
    expect((await k.service.search('alpha'))[0]!.id).toBe(alpha!.id);
  });

  it('end when the declaration is renamed, removed or its file is deleted', async () => {
    const k = await project({ 'a.ts': 'export function alpha() {}', 'b.ts': 'export function beta() {}', 'c.ts': 'export function gamma() {}' });
    const ids = Object.fromEntries(await Promise.all(['alpha', 'beta', 'gamma'].map(async name => [name, (await k.service.search(name))[0]!.id])));
    k.write('a.ts', 'export function alphaRenamed() {}');
    k.write('b.ts', '// emptied');
    unlinkSync(join(k.root, 'c.ts'));
    for (const name of ['alpha', 'beta', 'gamma']) await expect(k.service.source(ids[name]!)).rejects.toThrow('no longer exists');
  });

  it('tell two declarations apart that share a name, and never answer for the wrong one', async () => {
    const k = await project({ 'a.ts': 'export class A { run() { return 1; } }\nexport class B { run() { return 2; } }' });
    const runs = await k.service.search('run');
    const a = runs.find(symbol => symbol.qualifiedName === 'A.run')!;
    const b = runs.find(symbol => symbol.qualifiedName === 'B.run')!;
    expect(a.id).not.toBe(b.id);
    k.write('a.ts', '// shifted\nexport class A { run() { return 3; } }');
    expect((await k.service.source(a.id)).source).toBe('run() { return 3; }');
    await expect(k.service.source(b.id)).rejects.toThrow('no longer exists');
  });

  it('end for a lone declaration when a second of the same name appears, instead of reaching the wrong one', async () => {
    const k = await project({ 'a.ts': 'export function f(a: string | number) { return a; }' });
    const before = (await k.service.search('f')).map(symbol => symbol.id);
    expect(before).toHaveLength(1);
    k.write('a.ts', 'export function f(a: string): string;\nexport function f(a: string | number) { return a; }');
    const two = (await k.service.search('f')).map(symbol => symbol.id);
    expect(new Set(two).size).toBe(2);
    expect(two).not.toContain(before[0]);
    // Once there are several, each keeps its id when another is added, because its signature names it.
    k.write('a.ts', 'export function f(a: string): string;\nexport function f(a: number): number;\nexport function f(a: string | number) { return a; }');
    const three = (await k.service.search('f')).map(symbol => symbol.id);
    expect(three).toHaveLength(3);
    for (const id of two) expect(three).toContain(id);
  });

  it('give context after an edit too', async () => {
    const k = await project({ 'a.ts': 'export interface User { name: string }\nexport function greet(user: User) { return user.name; }' });
    const [greet] = await k.service.search('greet');
    k.write('a.ts', 'export interface User { name: string; age: number }\nexport function greet(user: User) { return user.name + user.age; }');
    const bundle = JSON.parse(await k.service.context(greet!.id, 1000));
    expect(bundle.snippets[0].source).toContain('user.age');
    expect(JSON.stringify(bundle)).toContain('age: number');
  });
});

