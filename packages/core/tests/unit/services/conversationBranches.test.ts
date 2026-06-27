import { describe, it, expect } from 'vitest';
import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import {
  BranchError, MAX_FORKS, MAX_VERSIONS_PER_MESSAGE, branchInfo, emptyBranchStore, ensureMessageIds, pruneBranchStore,
  sanitizeBranchStore, startEdit, switchVersion, type BranchStore,
} from '../../../src/services/session/conversationBranches.js';
import { deserializeMessages, serializeMessages, serializedMessageId } from '../../../src/services/session/messageSerializer.js';
import { sanitizeMessageHistory } from '../../../src/services/session/sanitizeMessageHistory.js';

const human = (id: string, content: string) => new HumanMessage({ content, id });
const ai = (id: string, content: string, tool_calls?: Array<{ id: string; name: string; args: Record<string, unknown> }>) => new AIMessage({ content, id, ...(tool_calls ? { tool_calls } : {}) });
const tool = (id: string, content: string, tool_call_id: string) => new ToolMessage({ content, id, tool_call_id });
const ids = (messages: BaseMessage[]) => messages.map(m => m.id);
const text = (messages: BaseMessage[]) => messages.map(m => String(m.content));
const codeOf = (fn: () => unknown) => { try { fn(); return null; } catch (e) { return e instanceof BranchError ? e.code : `other:${(e as Error).message}`; } };

/** h1 a1 h2 a2 h3 a3 */
const conversation = () => [human('h1', 'one'), ai('a1', 'r1'), human('h2', 'two'), ai('a2', 'r2'), human('h3', 'three'), ai('a3', 'r3')];

describe('ensureMessageIds', () => {
  it('stamps only messages without an id, uniquely, and reports whether it changed anything', () => {
    const a = new HumanMessage('x'); const b = new AIMessage({ content: 'y', id: 'keep' });
    expect(ensureMessageIds([a, b])).toBe(true);
    expect(a.id).toBeTruthy(); expect(b.id).toBe('keep');
    expect(ensureMessageIds([a, b])).toBe(false);
    const many = Array.from({ length: 50 }, () => new HumanMessage('m'));
    ensureMessageIds(many);
    expect(new Set(many.map(m => m.id)).size).toBe(50);
  });
});

describe('startEdit', () => {
  it('cuts the transcript before the edited message and stores the old version beside it', () => {
    const messages = conversation();
    const result = startEdit(messages, emptyBranchStore(), 'h2', 'h2b');
    expect(ids(result.messages)).toEqual(['h1', 'a1']);
    const fork = result.store.forks[0]!;
    expect(fork.parentId).toBe('a1');
    expect(fork.versions.map(v => v.userMessageId)).toEqual(['h2', 'h2b']);
    expect(fork.active).toBe(1);
    expect(fork.versions[1]!.tail).toBeNull();
    expect(deserializeMessages(fork.versions[0]!.tail!).map(m => m.id)).toEqual(['h2', 'a2', 'h3', 'a3']);
  });

  it('works for the very first message (no parent)', () => {
    const result = startEdit(conversation(), emptyBranchStore(), 'h1', 'h1b');
    expect(result.messages).toEqual([]);
    expect(result.store.forks[0]!.parentId).toBeNull();
    expect(deserializeMessages(result.store.forks[0]!.versions[0]!.tail!).length).toBe(6);
  });

  it('does not mutate its inputs', () => {
    const messages = conversation();
    const store = emptyBranchStore();
    const before = JSON.stringify(serializeMessages(messages));
    startEdit(messages, store, 'h2', 'h2b');
    expect(messages).toHaveLength(6);
    expect(JSON.stringify(serializeMessages(messages))).toBe(before);
    expect(store.forks).toEqual([]);
  });

  it('preserves tool-call/result pairs in the stored tail', () => {
    const messages = [human('h1', 'go'), ai('a1', '', [{ id: 'call-1', name: 'read', args: { p: 1 } }]), tool('t1', 'file', 'call-1'), ai('a2', 'done')];
    const { store } = startEdit(messages, emptyBranchStore(), 'h1', 'h1b');
    const restored = deserializeMessages(store.forks[0]!.versions[0]!.tail!);
    expect(restored.map(m => m.getType())).toEqual(['human', 'ai', 'tool', 'ai']);
    expect((restored[1] as AIMessage).tool_calls?.[0]?.id).toBe('call-1');
    expect(sanitizeMessageHistory(restored)).toHaveLength(4);
  });

  it('a second edit of the same message adds a third version to the same fork', () => {
    const first = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
    const live = [...first.messages, human('h2b', 'two edited'), ai('a2b', 'r2b')];
    const second = startEdit(live, first.store, 'h2b', 'h2c');
    expect(second.store.forks).toHaveLength(1);
    const fork = second.store.forks[0]!;
    expect(fork.versions.map(v => v.userMessageId)).toEqual(['h2', 'h2b', 'h2c']);
    expect(fork.active).toBe(2);
    expect(fork.versions.map(v => v.tail === null)).toEqual([false, false, true]);
    expect(ids(deserializeMessages(fork.versions[1]!.tail!))).toEqual(['h2b', 'a2b']);
  });

  it('rejects bad requests with stable error codes', () => {
    const messages = conversation();
    expect(codeOf(() => startEdit(messages, emptyBranchStore(), 'nope', 'x'))).toBe('message-not-found');
    expect(codeOf(() => startEdit(messages, emptyBranchStore(), 'a1', 'x'))).toBe('not-a-user-message');
    expect(codeOf(() => startEdit(messages, emptyBranchStore(), 'h2', ''))).toBe('missing-message-id');
    const noParentId = [new AIMessage('no id'), human('h', 'x')];
    expect(codeOf(() => startEdit(noParentId, emptyBranchStore(), 'h', 'n'))).toBe('missing-message-id');
  });

  it('refuses a duplicate version id and a message that is not the active version', () => {
    const first = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
    const live = [...first.messages, human('h2b', 'edited')];
    expect(codeOf(() => startEdit(live, first.store, 'h2b', 'h2'))).toBe('duplicate-version-id');
    // 'h2' is a stored (inactive) version, so a transcript that contains it is inconsistent with the fork.
    const confused = [...first.messages, human('h2', 'old again')];
    expect(codeOf(() => startEdit(confused, first.store, 'h2', 'h2z'))).toBe('inconsistent-fork');
  });

  it('caps versions per message and forks per conversation', () => {
    let messages: BaseMessage[] = [human('m0', 'start'), ai('r0', 'reply')];
    let store: BranchStore = emptyBranchStore();
    for (let i = 1; i < MAX_VERSIONS_PER_MESSAGE; i++) {
      const edit = startEdit(messages, store, `m${i - 1}`, `m${i}`);
      store = edit.store;
      messages = [...edit.messages, human(`m${i}`, `v${i}`), ai(`r${i}`, `reply ${i}`)];
    }
    expect(store.forks[0]!.versions).toHaveLength(MAX_VERSIONS_PER_MESSAGE);
    expect(codeOf(() => startEdit(messages, store, `m${MAX_VERSIONS_PER_MESSAGE - 1}`, 'overflow'))).toBe('too-many-versions');

    const many: BranchStore = { version: 1, forks: Array.from({ length: MAX_FORKS }, (_, i) => ({ id: `f${i}`, parentId: `p${i}`, versions: [{ userMessageId: `u${i}`, tail: null }], active: 0 })) };
    expect(codeOf(() => startEdit(conversation(), many, 'h2', 'n'))).toBe('too-many-versions');
  });
});

describe('switchVersion', () => {
  it('restores the other version and stores the current one, and switching back is lossless', () => {
    const original = conversation();
    const edit = startEdit(original, emptyBranchStore(), 'h2', 'h2b');
    const live = [...edit.messages, human('h2b', 'two edited'), ai('a2b', 'r2b')];

    const toOld = switchVersion(live, edit.store, edit.forkId, 0);
    expect(ids(toOld.messages)).toEqual(['h1', 'a1', 'h2', 'a2', 'h3', 'a3']);
    expect(text(toOld.messages)).toEqual(text(original));
    expect(toOld.store.forks[0]!.active).toBe(0);
    expect(toOld.store.forks[0]!.versions.map(v => v.tail === null)).toEqual([true, false]);

    const back = switchVersion(toOld.messages, toOld.store, edit.forkId, 1);
    expect(ids(back.messages)).toEqual(['h1', 'a1', 'h2b', 'a2b']);
    // The original version is stored again, with exactly the messages it had.
    expect(deserializeMessages(back.store.forks[0]!.versions[0]!.tail!).map(m => m.id)).toEqual(['h2', 'a2', 'h3', 'a3']);
    expect(back.store.forks[0]!.active).toBe(1);
    expect(back.store.forks[0]!.versions[1]!.tail).toBeNull();
  });

  it('is a no-op for the already active version', () => {
    const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
    const live = [...edit.messages, human('h2b', 'x')];
    const same = switchVersion(live, edit.store, edit.forkId, 1);
    expect(same.messages).toBe(live);
    expect(same.store).toBe(edit.store);
  });

  it('can switch away from an edit that was started but never sent (empty live tail)', () => {
    const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
    const toOld = switchVersion(edit.messages, edit.store, edit.forkId, 0);
    expect(ids(toOld.messages)).toEqual(['h1', 'a1', 'h2', 'a2', 'h3', 'a3']);
  });

  it('keeps nested forks and their selections when an outer fork is switched away and back', () => {
    // Outer edit at h1, then (inside the new version) an inner edit at its second user message.
    const outer = startEdit(conversation(), emptyBranchStore(), 'h1', 'h1b');
    let live: BaseMessage[] = [human('h1b', 'one edited'), ai('b1', 'rb1'), human('b2', 'ask more'), ai('b3', 'rb3')];
    const inner = startEdit(live, outer.store, 'b2', 'b2b');
    live = [...inner.messages, human('b2b', 'ask differently'), ai('b4', 'rb4')];
    expect(branchInfo(live, inner.store).size).toBe(2);

    const toOriginal = switchVersion(live, inner.store, outer.forkId, 0);
    expect(ids(toOriginal.messages)).toEqual(['h1', 'a1', 'h2', 'a2', 'h3', 'a3']);
    // The inner fork's parent ('b1') is not visible now, so its switcher is hidden...
    expect(branchInfo(toOriginal.messages, toOriginal.store).has('b2b')).toBe(false);
    // ...but it is not lost: coming back restores the inner selection exactly.
    const backIn = switchVersion(toOriginal.messages, toOriginal.store, outer.forkId, 1);
    expect(ids(backIn.messages)).toEqual(['h1b', 'b1', 'b2b', 'b4']);
    const innerInfo = branchInfo(backIn.messages, backIn.store).get('b2b')!;
    expect(innerInfo).toMatchObject({ position: 2, count: 2 });
  });

  it('rejects unknown forks, bad indexes, forks outside the conversation and inconsistent state', () => {
    const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
    const live = [...edit.messages, human('h2b', 'x')];
    expect(codeOf(() => switchVersion(live, edit.store, 'missing', 0))).toBe('fork-not-found');
    expect(codeOf(() => switchVersion(live, edit.store, edit.forkId, 5))).toBe('version-not-found');
    expect(codeOf(() => switchVersion(live, edit.store, edit.forkId, -1))).toBe('version-not-found');
    expect(codeOf(() => switchVersion(live, edit.store, edit.forkId, 0.5))).toBe('version-not-found');
    expect(codeOf(() => switchVersion([human('other', 'x')], edit.store, edit.forkId, 0))).toBe('fork-not-in-conversation');
    const wrongTail = [...edit.messages, human('intruder', 'x')];
    expect(codeOf(() => switchVersion(wrongTail, edit.store, edit.forkId, 0))).toBe('inconsistent-fork');
  });
});

describe('branchInfo', () => {
  it('is empty without forks and reports 1-based position and count for versioned messages', () => {
    expect(branchInfo(conversation(), emptyBranchStore()).size).toBe(0);
    const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
    const live = [...edit.messages, human('h2b', 'x'), ai('a2b', 'y')];
    const info = branchInfo(live, edit.store);
    expect([...info.keys()]).toEqual(['h2b']);
    expect(info.get('h2b')).toEqual({ forkId: edit.forkId, position: 2, count: 2 });
    expect(branchInfo(switchVersion(live, edit.store, edit.forkId, 0).messages, switchVersion(live, edit.store, edit.forkId, 0).store).get('h2')).toMatchObject({ position: 1, count: 2 });
  });

  it('ignores messages without ids and a fork whose parent differs', () => {
    const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
    const unrelated = [human('h1', 'one'), ai('different-parent', 'r'), human('h2b', 'x')];
    expect(branchInfo(unrelated, edit.store).size).toBe(0);
    expect(branchInfo([new HumanMessage('no id')], edit.store).size).toBe(0);
  });
});

describe('pruneBranchStore', () => {
  it('drops forks whose parent is gone but keeps forks nested in stored tails', () => {
    const outer = startEdit(conversation(), emptyBranchStore(), 'h1', 'h1b');
    const live: BaseMessage[] = [human('h1b', 'x'), ai('b1', 'y'), human('b2', 'z')];
    const inner = startEdit(live, outer.store, 'b2', 'b2b');
    // Visible transcript is the *original* version: the inner fork lives inside a stored tail.
    const original = switchVersion([...inner.messages, human('b2b', 'q')], inner.store, outer.forkId, 0);
    expect(original.store.forks).toHaveLength(2);
    // After a compaction that leaves only a summary, forks nested in stored tails are still reachable
    // (through the root fork) because switching versions can bring their parents back.
    const afterCompaction = pruneBranchStore([new AIMessage({ content: 'summary', id: 'sum' })], original.store);
    expect(afterCompaction.forks.map(f => f.parentId)).toEqual([null, 'b1']);
    // A fork whose parent exists neither in the transcript nor in any stored tail is dropped.
    const withGhost: BranchStore = { ...original.store, forks: [...original.store.forks, { id: 'ghost', parentId: 'never-existed', versions: [{ userMessageId: 'g', tail: null }], active: 0 }] };
    expect(pruneBranchStore(original.messages, withGhost).forks.map(f => f.id)).not.toContain('ghost');
  });

  it('returns the same store when nothing is dropped', () => {
    const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
    expect(pruneBranchStore(edit.messages, edit.store)).toBe(edit.store);
  });
});

describe('sanitizeBranchStore', () => {
  it('returns an empty store for junk input', () => {
    for (const junk of [null, undefined, 'x', 42, [], {}, { version: 2, forks: [] }, { version: 1 }, { version: 1, forks: 'no' }]) {
      expect(sanitizeBranchStore(junk)).toEqual(emptyBranchStore());
    }
  });

  it('keeps valid forks, drops invalid ones, and repairs the one-active-version invariant', () => {
    const tail = [{ type: 'human', content: 'x', additional_kwargs: { flexcrew_message_id: 'u2' } }];
    const store = sanitizeBranchStore({
      version: 1,
      forks: [
        { id: 'good', parentId: null, active: 0, versions: [{ userMessageId: 'u1', tail: [{ type: 'human', content: 'wrongly stored' }] }, { userMessageId: 'u2', tail }] },
        { id: 'good', parentId: null, active: 0, versions: [{ userMessageId: 'dup', tail: null }] },
        { id: 'bad-active', parentId: 'p', active: 9, versions: [{ userMessageId: 'u', tail: null }] },
        { id: 'bad-version', parentId: 'p', active: 0, versions: [{ userMessageId: '', tail: null }] },
        { id: 'bad-parent', parentId: 5, active: 0, versions: [{ userMessageId: 'u', tail: null }] },
        { id: 'missing-tail', parentId: 'p', active: 0, versions: [{ userMessageId: 'a', tail: null }, { userMessageId: 'b' }] },
      ],
    });
    expect(store.forks.map(f => f.id)).toEqual(['good', 'missing-tail']);
    expect(store.forks[0]!.versions[0]!.tail).toBeNull();
    expect(store.forks[0]!.versions[1]!.tail).toEqual(tail);
    expect(store.forks[1]!.versions[1]!.tail).toEqual([]);
  });

  it('drops a fork that lists the same message id twice', () => {
    const store = sanitizeBranchStore({
      version: 1,
      forks: [{ id: 'dup', parentId: null, active: 0, versions: [{ userMessageId: 'u', tail: null }, { userMessageId: 'u', tail: [] }] }],
    });
    expect(store.forks).toEqual([]);
  });

  it('survives a JSON round trip of a real store', () => {
    const edit = startEdit(conversation(), emptyBranchStore(), 'h2', 'h2b');
    expect(sanitizeBranchStore(JSON.parse(JSON.stringify(edit.store)))).toEqual(edit.store);
  });
});

describe('ids through storage and sanitising', () => {
  it('message ids survive serialize/deserialize and history sanitising', () => {
    const messages = conversation();
    const restored = deserializeMessages(serializeMessages(messages));
    expect(ids(restored)).toEqual(ids(messages));
    expect(serializeMessages(messages).map(serializedMessageId)).toEqual(ids(messages));
    expect(ids(sanitizeMessageHistory(restored))).toEqual(ids(messages));
  });
});

// ---------------------------------------------------------------------------------------------
// Randomised test: apply many random chats / edits / switches and check invariants after each step.
// ---------------------------------------------------------------------------------------------

/** Small seeded PRNG so any failure is reproducible. */
function mulberry32(seed: number) {
  let a = seed;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

describe('randomised branching (invariants hold after every operation)', () => {
  for (const seed of [1, 2, 3, 7, 42, 1234]) {
    it(`seed ${seed}`, () => {
      const random = mulberry32(seed);
      const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)]!;
      let counter = 0;
      const nextId = (prefix: string) => `${prefix}${++counter}`;
      let messages: BaseMessage[] = [];
      let store = emptyBranchStore();

      const chat = () => { messages = [...messages, human(nextId('h'), `q${counter}`), ai(nextId('a'), `r${counter}`)]; };

      const allIds = () => {
        const out: string[] = [...messages.map(m => m.id!)];
        for (const fork of store.forks) for (const v of fork.versions) for (const item of v.tail ?? []) out.push(serializedMessageId(item)!);
        return out;
      };

      const check = (step: string) => {
        const live = messages.map(m => m.id!);
        expect(new Set(live).size, `${step}: live ids unique`).toBe(live.length);
        for (const fork of store.forks) {
          expect(fork.versions.filter(v => v.tail === null).length, `${step}: one active version per fork`).toBe(1);
          expect(fork.versions[fork.active]!.tail, `${step}: active tail is null`).toBeNull();
        }
        const everything = allIds();
        expect(new Set(everything).size, `${step}: every message id appears once across live + stored`).toBe(everything.length);
      };

      for (let step = 0; step < 220; step++) {
        const op = random();
        if (messages.length === 0 || op < 0.4) chat();
        else if (op < 0.7) {
          const humans = messages.filter(m => m.getType() === 'human');
          const target = pick(humans);
          const newId = nextId('e');
          const edit = startEdit(messages, store, target.id!, newId);
          store = edit.store;
          messages = [...edit.messages, human(newId, `edited ${newId}`), ai(nextId('a'), `reply ${counter}`)];
        } else {
          const info = [...branchInfo(messages, store).values()];
          if (info.length === 0) { chat(); check(`step ${step} chat`); continue; }
          const forkInfo = pick(info);
          const fork = store.forks.find(f => f.id === forkInfo.forkId)!;
          const target = Math.floor(random() * fork.versions.length);
          const beforeMessages = JSON.stringify(serializeMessages(messages));
          const beforeStore = JSON.stringify(store);
          const moved = switchVersion(messages, store, fork.id, target);
          expect(moved.messages.find(m => m.id === fork.versions[target]!.userMessageId), `step ${step}: target user message is live`).toBeDefined();
          // Switching away and straight back must restore the exact conversation and store.
          const returned = switchVersion(moved.messages, moved.store, fork.id, fork.active);
          expect(JSON.stringify(serializeMessages(returned.messages)), `step ${step}: round trip messages`).toBe(beforeMessages);
          expect(JSON.stringify(returned.store), `step ${step}: round trip store`).toBe(beforeStore);
          messages = moved.messages; store = moved.store;
        }
        check(`step ${step}`);
      }
    });
  }
});
