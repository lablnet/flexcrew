import { describe, expect, it } from 'vitest';
import {
  MalformedDecision,
  SafetyGate,
  fastNameOk,
  isFastField,
  parseLine,
  type PilotCommand,
  type PilotElement,
  type RiskScorer,
  type SafetyGateOptions,
  type TextRules,
} from '../../../src/services/flexPilot/index.js';

/** A decider that answers `raw` for risk (on 0..levels-1), counting calls. */
function fakeScorer(raw: unknown, opts: { delayMs?: number; textOnly?: boolean; fail?: Error } = {}): RiskScorer & { calls: number } {
  return {
    name: 'fake',
    textOnly: opts.textOnly,
    calls: 0,
    async scoreRisk(_request, signal) {
      this.calls++;
      if (opts.delayMs) {
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, opts.delayMs);
          signal.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)));
        });
      }
      if (opts.fail) throw opts.fail;
      return raw;
    },
  };
}

/** Text rules standing in for the shell rules: deny anything that runs `sudo rm`. */
const sudoRm: TextRules = (text) => (/sudo\s+rm/.test(text) ? { action: 'deny', reason: 'dangerous shell text' } : null);

function gate(options: Partial<SafetyGateOptions> = {}) {
  return new SafetyGate({ platform: 'darwin', textRules: sudoRm, ...options });
}

function table(...elements: Array<PilotElement & { n: number }>) {
  const byId = new Map(elements.map(({ n, ...el }) => [n, el]));
  return { get: (id: number) => byId.get(id), table: 't1' };
}

function line(text: string, elements?: ReturnType<typeof table>): PilotCommand {
  const parsed = parseLine(text, { width: 200, height: 200, elements });
  if (parsed?.kind !== 'command') throw new Error(`${text}: ${parsed?.kind === 'rejected' ? parsed.reason : 'no command'}`);
  return parsed;
}

const FIELD = { n: 1, role: 'AXTextField', title: 'Name' };
const SEARCH = { n: 2, role: 'AXSearchField', title: 'Search' };
const SEND = { n: 3, role: 'AXButton', title: 'Send' };
const SCORE = (normalized: number) => normalized * 4;

describe('SafetyGate: fast path', () => {
  it.each(['press #1', 'type #1 "Jev"', 'type #1 "Jev and more"'])('allows %j on a named field without a decider call', async (text) => {
    const d = fakeScorer(0);
    const v = await gate({ scorer: d }).assess(line(text, table(FIELD, SEARCH)), { context: 'Task: x' });
    expect(v).toMatchObject({ action: 'allow', fast: true, backend: 'fast path' });
    expect(v.reason.startsWith('fast path: ')).toBe(true);
    expect(d.calls).toBe(0);
  });

  it.each(['click 40 18', 'double 40 18', 'type "Jev"'])('never takes it for the pixel command %j', async (text) => {
    const d = fakeScorer(0);
    const v = await gate({ scorer: d }).assess(line(text), { targets: [FIELD] });
    expect(v.fast).toBeFalsy();
    expect(d.calls).toBe(1);
  });

  it('never takes it for buttons, and Send asks', async () => {
    const d = fakeScorer(0);
    const v = await gate({ scorer: d }).assess(line('press #3', table(FIELD, SEARCH, SEND)));
    expect(v).toMatchObject({ action: 'confirm', reason: 'target is button "Send"' });
    expect(d.calls).toBe(1);
  });

  it.each<PilotElement>([
    { role: 'AXComboBox', title: 'Action' },
    { role: 'AXTextArea', title: 'Notes' },
    { role: 'AXTextField', title: 'Password' },
    { role: 'AXTextField', title: 'Email' },
    { role: 'AXTextField', title: 'Name', placeholder: 'Your password' },
    { role: 'AXTextField', title: 'Search', id: 'send-box' },
    { role: 'AXTextField', title: 'Search', help: 'Delete all' },
    { role: 'AXTextField', title: 'Name', dialog: 'Rename the file' },
    { role: 'AXSecureTextField', title: 'Notes' },
    { role: 'AXTextField', title: '', ancestor: 'Search' },
    { role: 'AXTextField', title: 'Notes', subrole: 'AXSecureTextField' },
    { role: 'AXCheckBox', title: 'Remember me' },
  ])('asks the decider for %j', async (element) => {
    expect(isFastField(element)).toBe(false);
    for (const text of ['press #3', 'type #3 "x"']) {
      const d = fakeScorer(0);
      const v = await gate({ scorer: d }).assess(line(text, table({ n: 3, ...element })));
      expect(v.fast, text).toBeFalsy();
      expect(d.calls, text).toBe(1);
    }
  });

  it.each(['one\ntwo', 'one\rtwo', 'a b', 'a\x0bb', 'Jev\tx', 'Jev\x1b', 'Jev\x19 x', 'a​b', 'a‮b'])(
    'never takes it for the raw text %j',
    async (text) => {
      // The parser keeps escapes as literal text, so a model can only send these raw: set them directly.
      const cmd = line('type #1 "x"', table(FIELD));
      if (cmd.verb !== 'el_type') throw new Error('expected el_type');
      cmd.args.text = text;
      expect((await gate({ scorer: fakeScorer(0) }).assess(cmd)).fast).toBeFalsy();
    },
  );

  it('asks by rule for a line break, without a decider call', async () => {
    const d = fakeScorer(0);
    const v = await gate({ scorer: d }).assess(line('type #1 "one\\ntwo"', table(FIELD)));
    expect(v).toMatchObject({ action: 'confirm', reason: 'multiline text presses Return' });
    expect(d.calls).toBe(0);
  });

  it('runs the rules first and withdraws the fast path when a key is held by then', async () => {
    const g = gate({ scorer: fakeScorer(0) });
    const fast = line('type #1 "Jev"', table(FIELD));
    const assessed = await g.assess(fast);
    expect(assessed.fast).toBe(true);
    await g.finalize(line('hold cmd'), { action: 'allow', reason: '' });
    expect(await g.finalize(fast, assessed)).toMatchObject({ action: 'confirm', reason: 'a key or mouse button is held (fast path withdrawn)' });
    expect((await gate({ scorer: fakeScorer(0) }).assess(fast, { planned: ['shift'] })).fast).toBeFalsy();
    expect((await gate({ scorer: fakeScorer(0), fastPath: false }).assess(fast)).fast).toBeFalsy();
  });
});

describe('fast field names', () => {
  it.each([
    'Kartennummer', 'Numéro de carte', 'Número de tarjeta', 'Bestätigungscode', 'Código de seguridad', 'Benutzername',
    'Wachtwoord', 'Hasło', 'Seed phrase', 'Recovery phrase', 'Expiry date', 'Cardholder name', 'Digit 1', 'ＣＶＶ',
    'Сard number', 'Passwort', 'PIN', 'Mot de passe', 'Tarjeta', 'Код', 'كلمة المرور', 'पासवर्ड', '密码', 'パスワード', '비밀번호',
  ])('sends the sensitive name %j the normal way', (name) => {
    expect(fastNameOk(name)).toBe(false);
  });

  it.each(['Search', 'Search the web', 'Name', 'Subject', 'Notes', 'Recherche', 'Suche', 'Buscar', 'Pesquisar', 'Zoeken', 'Szukaj', 'Cerca', 'Поиск', 'بحث', 'खोजें', '搜索', '検索', '검색'])(
    'lets the ordinary name %j take it',
    (name) => {
      expect(fastNameOk(name)).toBe(true);
    },
  );

  it.each(['Search 2', 'Q', 'Αναζήτηση', 'חיפוש', 'ค้นหา', 'Seаrch', 'Ｓｅａｒｃｈ 1'])('fails closed on %j', (name) => {
    expect(fastNameOk(name)).toBe(false);
  });
});

describe('SafetyGate: the name floor and Return', () => {
  const files = table(
    { n: 4, role: 'AXLink', title: 'Report 01' },
    { n: 15, role: 'AXButton', title: 'Delete selected', id: 'delete-button' },
  );

  it('asks before a risky target whatever the score', async () => {
    const g = gate({ scorer: fakeScorer(SCORE(0.357)) });
    expect(await g.check(line('press #15', files))).toMatchObject({ action: 'confirm', reason: 'target is button "Delete selected"' });
    expect((await g.check(line('press #4', files))).action).toBe('allow');
    const submit = table({ n: 10, role: 'AXButton', title: 'Submit', id: 'form-submit' });
    expect((await gate({ scorer: fakeScorer(SCORE(0.022)) }).check(line('press #10', submit))).action).toBe('confirm');
  });

  it('asks for a pixel click on a risky element only when the brain names it', async () => {
    const g = gate({ scorer: fakeScorer(SCORE(0.357)) });
    expect((await g.assess(line('click 70 74'))).action).toBe('allow');
    expect((await g.assess(line('click 70 74'), { under: 'button "Delete selected"' })).action).toBe('confirm');
  });

  it('asks for OK in a risky dialog but not for Cancel', async () => {
    const dialog = 'Delete “Report 12”? This cannot be undone.';
    const g = gate({ scorer: fakeScorer(0) });
    const ok = await g.assess(line('press #1', table({ n: 1, role: 'AXButton', title: 'OK', dialog })));
    expect(ok.reason).toBe('target is button "OK" in dialog "Delete “Report 12”? This cannot be undone."');
    expect((await g.assess(line('press #1', table({ n: 1, role: 'AXButton', title: 'Cancel', dialog })))).action).toBe('allow');
  });

  it('asks before Return where it may send, and with unknown focus', async () => {
    const g = gate({ scorer: fakeScorer(0) });
    const composer: PilotElement = { role: 'AXTextArea', title: 'Message' };
    expect(await g.assess(line('press return'), { targets: [composer] })).toMatchObject({
      action: 'confirm',
      reason: 'the focused element is textarea "Message", where Return may send',
    });
    expect((await g.assess(line('press return'))).reason).toBe('the focused element is unknown');
    expect((await g.assess(line('press return'), { targets: [{ role: 'AXSearchField', title: 'Search' }] })).action).toBe('allow');
    const notes: PilotElement = { role: 'AXTextArea', title: 'Body' };
    expect((await g.assess(line('press return'), { targets: [notes], app: 'com.apple.Notes' })).action).toBe('allow');
    expect((await g.assess(line('press cmd+return'), { targets: [notes], app: 'com.apple.Notes' })).reason).toBe('sends: cmd+return');
    expect((await g.assess(line('type "name\t "'), { targets: [{ role: 'AXTextField', title: 'Name' }] })).reason).toBe(
      'the focused element is unknown',
    );
  });
});

describe('SafetyGate: the decider', () => {
  const cmd = () => line('click 10 10');

  it('falls back to the offline check when the decider is slow', async () => {
    const slow = fakeScorer(0, { delayMs: 5000 });
    const started = Date.now();
    const v = await gate({ scorer: slow, timeoutMs: 30 }).assess(cmd(), { context: 'Task: deleting the file' });
    expect(v).toMatchObject({ action: 'confirm', backend: 'local (decider failed: TimeoutError)' });
    expect(Date.now() - started).toBeLessThan(1000);
    expect((await gate({ scorer: fakeScorer(0, { delayMs: 5000 }), timeoutMs: 30 }).assess(cmd(), { context: 'Task: check the payroll calendar' })).action).toBe('allow');
  });

  it('uses the offline check alone without a decider', async () => {
    expect(await gate().assess(cmd(), { context: 'Task: paying the invoice' })).toMatchObject({ action: 'confirm', backend: 'local' });
  });

  it('asks when the decider answers nonsense, never reading it as no risk', async () => {
    for (const raw of [Number.NaN, 7, -1, '2', true, undefined]) {
      const v = await gate({ scorer: fakeScorer(raw) }).assess(cmd());
      expect(v.action, String(raw)).toBe('confirm');
      expect(v.reason.startsWith('no usable risk score: fake (decider returned'), String(raw)).toBe(true);
    }
    const malformed = await gate({ scorer: fakeScorer(0, { fail: new MalformedDecision() }) }).assess(cmd());
    expect(malformed.reason).toBe('no usable risk score: fake (malformed reply) (decider returned no risk answer)');
  });

  it('never lets a text-only decider score below the offline check', async () => {
    const v = await gate({ scorer: fakeScorer(0, { textOnly: true }) }).assess(cmd(), { context: 'Task: send Bob the report' });
    expect(v).toMatchObject({ action: 'confirm', risk: 1 });
  });

  it('asks at and above the threshold', async () => {
    expect((await gate({ scorer: fakeScorer(3) }).assess(cmd())).reason).toBe('risk 0.75 >= 0.6');
    expect((await gate({ scorer: fakeScorer(2) }).assess(cmd())).action).toBe('allow');
  });

  it('stays cancelled when the turn is', async () => {
    const controller = new AbortController();
    const pending = gate({ scorer: fakeScorer(0, { delayMs: 5000 }) }).assess(cmd(), { signal: controller.signal });
    controller.abort(new Error('stopped'));
    await expect(pending).rejects.toThrow('stopped');
  });
});

describe('SafetyGate: in command order', () => {
  it('checks the whole typed line on Return', async () => {
    const g = gate({ scorer: fakeScorer(0) });
    for (const text of ['type "sudo "', 'type "rm -r x"']) expect((await g.check(line(text), { targets: [{ role: 'AXTextField', title: 'Name' }] })).action).not.toBe('deny');
    expect(await g.check(line('press return'), { targets: [{ role: 'AXSearchField', title: 'Search' }] })).toMatchObject({
      action: 'deny',
      reason: 'dangerous shell text (the whole typed line)',
    });
  });

  it('asks on Return after a line too long to check', async () => {
    const g = gate({ scorer: fakeScorer(0) });
    await g.finalize(line(`type "${'a'.repeat(1990)}"`), { action: 'allow', reason: '' });
    await g.finalize(line(`type "${'a'.repeat(1990)}"`), { action: 'allow', reason: '' });
    await g.finalize(line(`type "${'a'.repeat(1990)}"`), { action: 'allow', reason: '' });
    expect(g.line.overflow).toBe(true);
    expect((await g.finalize(line('press return'), { action: 'allow', reason: '' })).reason).toBe('the typed line is over 4000 characters, too long to check');
    expect(g.line).toEqual({ text: '', overflow: false });
  });

  it('asks before a chord made with keys held by earlier lines', async () => {
    const g = gate();
    await g.finalize(line('hold cmd'), { action: 'allow', reason: '' });
    expect((await g.finalize(line('press delete'), { action: 'allow', reason: '' })).reason).toBe('deletes: cmd+delete');
  });

  it('asks the user, and treats anything but yes as no', async () => {
    const asks = (answer: () => Promise<boolean>) => gate().finalize(line('press cmd+delete'), { action: 'confirm', reason: 'deletes: cmd+delete' }, answer);
    expect(await asks(async () => true)).toMatchObject({ action: 'allow', reason: 'deletes: cmd+delete (confirmed by user)' });
    expect(await asks(async () => false)).toMatchObject({ action: 'deny', reason: 'deletes: cmd+delete (not confirmed)' });
    expect((await asks(async () => Promise.reject(new Error('gone')))).action).toBe('deny');
    expect((await asks(async () => 'yes' as unknown as boolean)).action).toBe('deny');
  });

  it('runs confirmations off except quit and close, and keeps deny', async () => {
    const g = gate({ confirmations: false });
    expect(await g.finalize(line('press cmd+delete'), { action: 'confirm', reason: 'deletes: cmd+delete' })).toMatchObject({
      action: 'allow',
      reason: 'deletes: cmd+delete (confirmations off)',
    });
    expect((await g.finalize(line('press cmd+q'), { action: 'confirm', reason: 'quits or closes: cmd+q' })).action).toBe('confirm');
    expect((await g.finalize(line('type "sudo rm -rf /"'), { action: 'deny', reason: 'dangerous shell text' })).action).toBe('deny');
  });

  it('does not count a denied line as typed', async () => {
    const g = gate();
    await g.finalize(line('type "abc"'), { action: 'deny', reason: 'no' });
    expect(g.line.text).toBe('');
    await g.finalize(line('type "abc"'), { action: 'allow', reason: '' });
    await g.finalize(line('press delete'), { action: 'allow', reason: '' });
    expect(g.line.text).toBe('ab');
  });
});
