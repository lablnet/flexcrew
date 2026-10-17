import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { generateProject } from './projectGenerator.js';

/**
 * Coding tasks that need more than one file, for an agent working with and without the index.
 * Each is a small project hidden among generated filler files, a request written the way a user
 * would write it (it never names the file), a hidden acceptance check, and an `oracle`: the files
 * a correct solution leaves. The oracle proves the check can pass and the broken project fails it,
 * so a task that cannot be failed or cannot be solved is found without paying for a model.
 */
export interface AgentTask {
  name: string;
  prompt: string;
  /** Every file of the project, including the filler. */
  files: Record<string, string>;
  /** Files as a correct solution leaves them; the others stay as in `files`. */
  oracle: Record<string, string>;
  /** An ES module run with `out` (the folder the project was compiled into), `root` and `load(path)` in scope. */
  check: string;
}

const FILLER_FILES = 60;

function filler(seed: number): Record<string, string> {
  const files: Record<string, string> = {};
  // Only TypeScript: the check compiles every `.ts` file, and the filler is there to be searched past.
  for (const file of generateProject(FILLER_FILES, { seed, pythonShare: 0 })) files[file.path.replace('src/', 'src/generated/')] = file.source;
  return files;
}

const DISCOUNT = {
  'src/pricing/discount.ts': 'export function applyDiscount(price: number, percent: number): number {\n  return price - percent;\n}\n',
  'src/checkout/cart.ts': "import { applyDiscount } from '../pricing/discount.js';\n\nexport function cartTotal(prices: number[], percent: number): number {\n  return prices.reduce((sum, price) => sum + applyDiscount(price, percent), 0);\n}\n",
};

const ORDER_TOTAL = {
  'src/orders/total.ts': 'export interface Line { price: number; quantity: number }\n\nexport function calcTotal(lines: Line[]): number {\n  return lines.reduce((sum, line) => sum + line.price * line.quantity, 0);\n}\n',
  'src/orders/summary.ts': "import { calcTotal, type Line } from './total.js';\n\nexport function summarize(lines: Line[]): string {\n  return `${lines.length} lines, total ${calcTotal(lines)}`;\n}\n",
  'src/reports/daily.ts': "import { calcTotal, type Line } from '../orders/total.js';\n\nexport function dailyRevenue(orders: Line[][]): number {\n  return orders.map(calcTotal).reduce((sum, total) => sum + total, 0);\n}\n",
  'src/api/handlers.ts': "import { calcTotal } from '../orders/total.js';\n\nexport function totalHandler(body: { lines: { price: number; quantity: number }[] }): { total: number } {\n  return { total: calcTotal(body.lines) };\n}\n",
};

const PRICE_FORMAT = {
  'src/ui/format.ts': "export function formatPrice(amount: number): string {\n  return '$' + amount.toFixed(2);\n}\n",
  'src/ui/cartRow.ts': "import { formatPrice } from './format.js';\n\nexport function cartRow(name: string, price: number): string {\n  return `${name}: ${formatPrice(price)}`;\n}\n",
  'src/ui/receipt.ts': "import { formatPrice } from './format.js';\n\nexport interface Order { currency: 'USD' | 'EUR' | 'GBP'; lines: { price: number }[] }\n\nexport function renderReceipt(order: Order): string {\n  return order.lines.map(line => formatPrice(line.price)).join('\\n');\n}\n",
};

export function buildAgentTasks(seed = 1): AgentTask[] {
  const base = filler(seed);
  return [
    {
      name: 'find-and-fix-discount',
      prompt: 'Customers report that a 20% discount on a price of 50 gives 30 instead of 40. Find where the discount is calculated and fix it. A discount of 0 must change nothing and 100 must give 0. Do not change how the callers use it.',
      files: { ...base, ...DISCOUNT },
      oracle: { 'src/pricing/discount.ts': 'export function applyDiscount(price: number, percent: number): number {\n  return price * (1 - percent / 100);\n}\n' },
      check: `const { applyDiscount } = await load('src/pricing/discount.js'); const { cartTotal } = await load('src/checkout/cart.js');
assert.equal(applyDiscount(50, 20), 40); assert.equal(applyDiscount(100, 0), 100); assert.equal(applyDiscount(80, 100), 0);
assert.equal(cartTotal([50, 50], 20), 80);`,
    },
    {
      name: 'rename-across-files',
      prompt: 'Rename the function calcTotal to computeOrderTotal everywhere in the project: its definition and every file that imports or calls it. Behaviour must not change and no reference to the old name may remain.',
      files: { ...base, ...ORDER_TOTAL },
      oracle: Object.fromEntries(Object.entries(ORDER_TOTAL).map(([path, source]) => [path, source.replaceAll('calcTotal', 'computeOrderTotal')])),
      check: `const total = await load('src/orders/total.js'); assert.equal(typeof total.computeOrderTotal, 'function'); assert.equal(total.calcTotal, undefined);
assert.equal(total.computeOrderTotal([{ price: 2, quantity: 3 }]), 6);
assert.equal((await load('src/orders/summary.js')).summarize([{ price: 2, quantity: 3 }]), '1 lines, total 6');
assert.equal((await load('src/reports/daily.js')).dailyRevenue([[{ price: 1, quantity: 1 }], [{ price: 2, quantity: 2 }]]), 5);
assert.deepEqual((await load('src/api/handlers.js')).totalHandler({ lines: [{ price: 4, quantity: 2 }] }), { total: 8 });
for (const file of walk(root)) assert.ok(!readFileSync(file, 'utf8').includes('calcTotal'), file + ' still mentions calcTotal');`,
    },
    {
      name: 'add-parameter-through-callers',
      prompt: 'Make the price formatter support currencies: an optional second argument "USD" (default), "EUR" or "GBP" that selects the symbol ($, €, £). Existing callers must keep working, and the receipt must show prices in its order\'s currency.',
      files: { ...base, ...PRICE_FORMAT },
      oracle: {
        'src/ui/format.ts': "const SYMBOLS = { USD: '$', EUR: '€', GBP: '£' } as const;\n\nexport function formatPrice(amount: number, currency: keyof typeof SYMBOLS = 'USD'): string {\n  return SYMBOLS[currency] + amount.toFixed(2);\n}\n",
        'src/ui/receipt.ts': PRICE_FORMAT['src/ui/receipt.ts'].replace('formatPrice(line.price)', 'formatPrice(line.price, order.currency)'),
      },
      check: `const { formatPrice } = await load('src/ui/format.js');
assert.equal(formatPrice(12.5), '$12.50'); assert.equal(formatPrice(12.5, 'EUR'), '€12.50'); assert.equal(formatPrice(3, 'GBP'), '£3.00');
assert.equal((await load('src/ui/cartRow.js')).cartRow('Pen', 2), 'Pen: $2.00');
assert.equal((await load('src/ui/receipt.js')).renderReceipt({ currency: 'GBP', lines: [{ price: 5 }] }), '£5.00');`,
    },
  ];
}

/** Write a task's project, or the project with the oracle's files in place, into `directory`. */
export function writeTaskProject(task: AgentTask, directory: string, solved = false): void {
  const files = solved ? { ...task.files, ...task.oracle } : task.files;
  for (const [path, source] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), source);
  }
}

function walk(directory: string, found: string[] = []): string[] {
  for (const name of readdirSync(directory)) {
    const full = join(directory, name);
    if (statSync(full).isDirectory()) walk(full, found);
    else if (name.endsWith('.ts')) found.push(full);
  }
  return found;
}

/**
 * Compile the project's TypeScript into `scratch` and run the hidden check against it. The
 * project's own code is data until the check imports it, which is what the check is for.
 */
export function runHiddenCheck(root: string, check: string, scratch: string): { passed: boolean; output: string } {
  const out = join(scratch, 'compiled');
  for (const file of walk(root)) {
    const compiled = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }, fileName: file }).outputText;
    const target = join(out, relative(root, file).replace(/\.ts$/, '.js'));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, compiled);
  }
  writeFileSync(join(out, 'package.json'), '{"type":"module"}');
  const script = `import assert from 'node:assert/strict'; import { readFileSync, readdirSync, statSync } from 'node:fs'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url';
const out = ${JSON.stringify(out)}; const root = ${JSON.stringify(root)};
const load = path => import(pathToFileURL(join(out, path)).href);
const walk = (dir, found = []) => { for (const name of readdirSync(dir)) { const full = join(dir, name); if (statSync(full).isDirectory()) walk(full, found); else if (name.endsWith('.ts')) found.push(full); } return found; };
${check}`;
  try {
    execFileSync(process.execPath, ['--input-type=module', '-e', script], { timeout: 15_000, stdio: 'pipe', env: { ELECTRON_RUN_AS_NODE: '1', PATH: process.env.PATH } });
    return { passed: true, output: '' };
  } catch (error) {
    const failure = error as { stderr?: Buffer; message?: string };
    return { passed: false, output: (failure.stderr?.toString() || failure.message || '').slice(0, 1000) };
  }
}
