import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PilotRoutinesFile } from '../../../src/services/flexPilot/desktop/pilotRoutinesFile.js';
import { parseLine } from '../../../src/services/flexPilot/grammar/parseLine.js';
import type { PilotCommand, PilotElement } from '../../../src/services/flexPilot/grammar/types.js';
import type { PilotElements } from '../../../src/services/flexPilot/desktop/elementTable.js';
import {
  ROUTINE_LIMITS,
  RoutineRecording,
  describeStep,
  parseRoutinePlan,
  parseRoutines,
  removeRoutine,
  renameRoutine,
  routineNameProblem,
  routineToRun,
  saveRoutine,
  type PilotRoutinePlan,
} from '../../../src/services/flexPilot/routines/pilotRoutines.js';
import { RoutinePlanner } from '../../../src/services/flexPilot/planner/routinePlanner.js';
import type { ParsingPlanner } from '../../../src/services/flexPilot/planner/instantPlanner.js';
import type { PlanRequest } from '../../../src/services/flexPilot/planner/planRunner.js';

const button = (title: string, extra: Partial<PilotElement> = {}): PilotElement => ({ role: 'AXButton', title, enabled: true, ...extra });
const search: PilotElement = { role: 'AXSearchField', title: 'Search', enabled: true };

function table(elements: PilotElement[], truncated = false): PilotElements {
  const entries = elements.map((element, i) => ({ n: i + 1, element, centre: { x: 10, y: 10 } }));
  return { entries, truncated, table: 'shot-1', get: (n) => entries[n - 1]?.element };
}

/** A command as the parser makes it, against `elements`. */
function command(line: string, elements: PilotElement[] = []): PilotCommand {
  const parsed = parseLine(line, { width: 800, height: 600, elements: table(elements) });
  if (!parsed || parsed.kind !== 'command') throw new Error(`not a command: ${line}`);
  return parsed;
}

function record(request: string, lines: [string, PilotElement[]?][], mode: 'background' | 'drive' | 'dry-run' = 'background', app: string | null = 'Notes'): RoutineRecording {
  const recording = new RoutineRecording(request, app, mode);
  for (const [line, elements] of lines) recording.acknowledge(command(line, elements));
  return recording;
}

describe('recording a routine', () => {
  it('keeps controls by role and name, never their numbers or coordinates', () => {
    const plan = record('make a new note', [['press #2', [button('Back'), button('New Note')]], ['focus #1', [button('Body')]]]).candidate('done');
    expect(plan).toEqual({
      request: 'make a new note',
      app: 'Notes',
      steps: [{ action: 'press', role: 'AXButton', label: 'New Note' }, { action: 'focus', role: 'AXButton', label: 'Body' }],
    });
  });

  it('keeps a word of the request typed into a search field, by its place in the request', () => {
    const plan = record('find Groceries in Notes', [['type #1 "Groceries"', [search]]]).candidate('done');
    expect(plan?.steps).toEqual([{ action: 'type', role: 'AXSearchField', label: 'Search', word: 2 }]);
  });

  it('keeps nothing when the model typed its own text or typed into another field', () => {
    expect(record('make a note', [['type "hello there"']]).candidate('done')).toBeNull();
    expect(record('find Groceries', [['type #1 "Milk"', [search]]]).candidate('done')).toBeNull();
    expect(record('find Groceries', [['type #1 "Groceries"', [{ role: 'AXTextField', title: 'Title', enabled: true }]]]).candidate('done')).toBeNull();
    expect(record('find Groceries', [['type #1 "Groceries"', [{ role: 'AXSearchField', title: 'Search', subrole: 'AXSecureTextField', enabled: true }]]]).candidate('done')).toBeNull();
  });

  it('makes a coordinate click or a key a planned step, and stops recording after it', () => {
    const plan = record('archive it', [['press #1', [button('Select')]], ['click 10 10'], ['press #1', [button('Archive')]]]).candidate('done');
    expect(plan?.steps).toEqual([{ action: 'press', role: 'AXButton', label: 'Select' }, { action: 'plan' }]);
  });

  it('keeps opening an app by name', () => {
    expect(record('open notes', [['open "Notes"']]).candidate('done')?.steps).toEqual([{ action: 'open', label: 'Notes' }]);
    expect(record('open my downloads', [['open "Downloads"']]).candidate('done')).toBeNull();
  });

  it('offers nothing for a task that did not finish, only planned, or did not act', () => {
    expect(record('make a note', [['press #1', [button('New Note')]]]).candidate('stuck')).toBeNull();
    expect(record('make a note', [['click 10 10']]).candidate('done')).toBeNull();
    expect(record('make a note', [['press #1', [button('New Note')]]], 'dry-run').candidate('done')).toBeNull();
  });

  it('offers nothing for a request about a credential, or a control whose name looks like one', () => {
    expect(record('reset my password', [['press #1', [button('Reset')]]]).candidate('done')).toBeNull();
    const steps = record('open it', [['press #1', [button('Open')]], ['press #1', [button('sk-live-abcdefghijklmnopqrstuvwxyz123')]]]).candidate('done')?.steps;
    expect(steps).toEqual([{ action: 'press', role: 'AXButton', label: 'Open' }, { action: 'plan' }]);
  });

  it('offers nothing past the step limit', () => {
    const lines = Array.from({ length: ROUTINE_LIMITS.steps + 1 }, (): [string, PilotElement[]] => ['press #1', [button('Next')]]);
    expect(record('page through', lines).candidate('done')).toBeNull();
  });
});

const plan: PilotRoutinePlan = {
  request: 'find Groceries in Notes',
  app: 'Notes',
  steps: [{ action: 'press', role: 'AXButton', label: 'Search' }, { action: 'type', role: 'AXSearchField', label: 'Search', word: 2 }],
};

describe('keeping routines', () => {
  it('saves a checked plan under a plain name, replacing one of the same name', () => {
    const first = saveRoutine([], 'Find groceries', plan, 1);
    expect(first.ok && first.routines).toEqual([{ name: 'Find groceries', plan, savedAt: 1 }]);
    const again = saveRoutine(first.ok ? first.routines : [], '  find   GROCERIES ', plan, 2);
    expect(again.ok && again.routines.map((r) => [r.name, r.savedAt])).toEqual([['find GROCERIES', 2]]);
  });

  it('refuses a bad name, a bad plan or too many routines', () => {
    expect(routineNameProblem('')).toBe('give the routine a name');
    expect(routineNameProblem('x'.repeat(81))).toMatch(/under 80/);
    expect(routineNameProblem('my token')).toMatch(/password or key/);
    expect(saveRoutine([], 'x', { ...plan, steps: [] }, 1)).toEqual({ ok: false, reason: 'that task cannot be saved as a routine' });
    const full = Array.from({ length: ROUTINE_LIMITS.routines }, (_, i) => ({ name: `r${i}`, plan, savedAt: i }));
    expect(saveRoutine(full, 'one more', plan, 1)).toMatchObject({ ok: false });
  });

  it('renames a routine, keeping its steps, never onto another one or a bad name', () => {
    const kept = [{ name: 'Find groceries', plan, savedAt: 1 }, { name: 'Other', plan, savedAt: 2 }];
    const renamed = renameRoutine(kept, 'find groceries', '  Groceries  search ');
    expect(renamed.ok && renamed.routines.map((r) => r.name)).toEqual(['Groceries search', 'Other']);
    expect(renamed.ok && renamed.routines[0]!.plan).toBe(plan);
    expect(renameRoutine(kept, 'Find groceries', 'OTHER')).toEqual({ ok: false, reason: 'another routine has that name' });
    expect(renameRoutine(kept, 'Find groceries', 'find GROCERIES')).toMatchObject({ ok: true });
    expect(renameRoutine(kept, 'missing', 'x')).toEqual({ ok: false, reason: 'that routine is gone' });
    expect(renameRoutine(kept, 'Find groceries', 'my token')).toMatchObject({ ok: false });
  });

  it('removes a routine by name', () => {
    const kept = [{ name: 'Find groceries', plan, savedAt: 1 }];
    expect(removeRoutine(kept, 'find groceries')).toEqual({ ok: true, routines: [] });
    expect(removeRoutine(kept, 'other')).toEqual({ ok: false, reason: 'that routine is gone' });
  });

  it('runs a routine only on "run <name>", a spoken final period allowed', () => {
    const kept = [{ name: 'Find groceries', plan, savedAt: 1 }];
    expect(routineToRun(kept, 'run find groceries')?.name).toBe('Find groceries');
    expect(routineToRun(kept, 'Run Find Groceries.')?.name).toBe('Find groceries');
    expect(routineToRun(kept, 'find groceries')).toBeNull();
    expect(routineToRun(kept, 'run something else')).toBeNull();
  });

  it('drops anything read back that would not have been recorded', () => {
    const typedOther = { ...plan, steps: [{ action: 'type', role: 'AXSearchField', label: 'Search', word: 9 }] };
    const password = { ...plan, steps: [{ action: 'press', role: 'AXSecureTextField', label: 'Password' }] };
    const coordinates = { ...plan, steps: [{ action: 'click', x: 1, y: 2 }] };
    const path = { ...plan, steps: [{ action: 'open', label: '/etc/passwd' }] };
    for (const bad of [typedOther, password, coordinates, path, { ...plan, request: 'line\nbreak' }]) expect(parseRoutinePlan(bad)).toBeNull();
    expect(parseRoutines([{ name: 'ok', plan, savedAt: 1 }, { name: 'OK', plan, savedAt: 2 }, { name: 'bad', plan: coordinates, savedAt: 3 }, 'junk'])).toEqual([{ name: 'ok', plan, savedAt: 1 }]);
    expect(parseRoutines(null)).toEqual([]);
  });

  it('describes every step in words for review', () => {
    expect(plan.steps.map((s) => describeStep(s, plan.request))).toEqual(['Press the button "Search"', 'Type "Groceries" into the searchfield "Search"']);
    expect(describeStep({ action: 'plan' }, '')).toBe('Flex Pilot looks at the screen and finishes the task');
  });
});

describe('replaying a routine', () => {
  const fallbackRequests: PlanRequest[] = [];
  const fallback: ParsingPlanner = {
    parserOptions: () => ({}),
    async *plan(request) {
      fallbackRequests.push(request);
      yield 'done "planner"\n';
    },
  };
  const frames = new Map<object, PilotElements>();
  const frame = (elements: PilotElements) => {
    const key = {};
    frames.set(key, elements);
    return key;
  };
  const planner = (routine: PilotRoutinePlan = plan) =>
    new RoutinePlanner({ routine, fallback, size: (f) => (f && frames.has(f as object) ? { width: 800, height: 600, elements: frames.get(f as object) } : null) });
  const lines = async (p: RoutinePlanner, request: PlanRequest) => {
    let out = '';
    for await (const chunk of p.plan(request, new AbortController().signal)) out += typeof chunk === 'string' ? chunk : chunk.text;
    return out.trim().split('\n');
  };
  const request = (f: object, confirmed: string[] = []): PlanRequest => ({ task: plan.request, mode: 'background', frame: f, confirmed });

  it('writes each step against this turn\'s table, one per turn, and done after the last', async () => {
    fallbackRequests.length = 0;
    const p = planner();
    expect(await lines(p, request(frame(table([button('Other'), button('Search')]))))).toEqual(['press #2']);
    expect(await lines(p, request(frame(table([search])), ['press #2']))).toEqual(['type #1 "Groceries"', 'done "find Groceries in Notes"']);
    expect(p.completed).toBe(1);
    expect(fallbackRequests).toEqual([]);
  });

  it('hands off for good when a control is missing, ambiguous or disabled, saying how far it got', async () => {
    for (const elements of [[button('Other')], [button('Search'), button('Search')], [button('Search', { enabled: false })]]) {
      fallbackRequests.length = 0;
      const p = planner();
      expect(await lines(p, request(frame(table(elements))))).toEqual(['done "planner"']);
      expect(fallbackRequests[0]!.feedback?.at(-1)).toMatch(/^Saved routine: 0 of 2 steps ran; the next control, AXButton "Search", is not clearly on the screen\./);
      expect(await lines(p, request(frame(table([button('Search')]))))).toEqual(['done "planner"']);
    }
  });

  it('hands off when the table was cut, or the last step did not run', async () => {
    fallbackRequests.length = 0;
    expect(await lines(planner(), request(frame(table([button('Search')], true))))).toEqual(['done "planner"']);
    const p = planner();
    await lines(p, request(frame(table([button('Search')]))));
    expect(await lines(p, request(frame(table([search])), []))).toEqual(['done "planner"']);
    expect(fallbackRequests.at(-1)!.feedback?.at(-1)).toMatch(/its last step did not run/);
  });

  it('hands a planned step to the planner, and never types into a field that is not a search field', async () => {
    fallbackRequests.length = 0;
    await lines(planner({ ...plan, steps: [{ action: 'plan' }] }), request(frame(table([]))));
    expect(fallbackRequests[0]!.feedback?.at(-1)).toMatch(/the next step needs planning/);
    const typed = planner({ ...plan, steps: [{ action: 'type', role: 'AXSearchField', label: 'Search', word: 2 }] });
    expect(await lines(typed, request(frame(table([{ role: 'AXSearchField', title: 'Search', subrole: 'AXSecureTextField', enabled: true }]))))).toEqual(['done "planner"']);
  });

  it('opens an app step by name without a table', async () => {
    const p = planner({ request: 'open notes', app: null, steps: [{ action: 'open', label: 'Notes' }] });
    expect(await lines(p, { task: 'open notes', mode: 'background', frame: frame(table([])) })).toEqual(['open "Notes"', 'done "open notes"']);
  });
});

describe('PilotRoutinesFile', () => {
  it('keeps routines in a private file and reads them back checked', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pilot-routines-'));
    try {
      const file = new PilotRoutinesFile(dir);
      expect(file.list()).toEqual([]);
      file.write([{ name: 'Find groceries', plan, savedAt: 1 }]);
      expect(file.list().map((r) => r.name)).toEqual(['Find groceries']);
      expect(statSync(path.join(dir, 'flex-pilot-routines.json')).mode & 0o777).toBe(0o600);
      writeFileSync(path.join(dir, 'flex-pilot-routines.json'), JSON.stringify([{ name: 'x', plan: { ...plan, steps: [{ action: 'click' }] }, savedAt: 1 }]));
      expect(file.list()).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
