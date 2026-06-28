import assert from 'node:assert/strict';
import { test } from 'node:test';
import { speakableSentences } from '../src/renderer/src/lib/voice/readAloud.js';
import {
  buildCanonicalIndex,
  canonicalText,
  isUnspokenElement,
  locateSentence,
  type TextSpan,
} from '../src/renderer/src/lib/voice/textHighlight.js';

/** The displayed text covered by a span (what the user would see highlighted). */
function covered(segments: string[], span: TextSpan | null): string | null {
  if (!span) return null;
  let out = '';
  for (let i = span.start.segment; i <= span.end.segment; i++) {
    const from = i === span.start.segment ? span.start.offset : 0;
    const to = i === span.end.segment ? span.end.offset : segments[i]!.length;
    out += segments[i]!.slice(from, to);
  }
  return out;
}

/** Locate every sentence of `markdown` (as the chunker splits it) in the rendered segments. */
function highlights(markdown: string, segments: string[]): Array<string | null> {
  const sentences = speakableSentences(markdown);
  return sentences.map((_, i) => covered(segments, locateSentence(segments, sentences, i)));
}

test('canonicalText ignores case, punctuation, whitespace and emoji', () => {
  assert.equal(canonicalText('Hello, World!  It’s 3.14 🎉'), 'helloworldits314');
  assert.equal(canonicalText(''), '');
});

test('buildCanonicalIndex maps every canonical character back to its segment and offset', () => {
  const index = buildCanonicalIndex(['Ab ', 'c']);
  assert.equal(index.text, 'abc');
  assert.deepEqual(index.points, [{ segment: 0, offset: 0 }, { segment: 0, offset: 1 }, { segment: 1, offset: 0 }]);
});

test('bold, italic, links and inline code split across text nodes', () => {
  const md = 'This is **really** important for _everyone_ here. Read [the guide](https://x.dev/guide) and run `pnpm test` today.';
  // How react-markdown renders it: one text node per inline element.
  const segments = ['This is ', 'really', ' important for ', 'everyone', ' here. Read ', 'the guide', ' and run ', 'pnpm test', ' today.'];
  assert.deepEqual(highlights(md, segments), [
    'This is really important for everyone here',
    'Read the guide and run pnpm test today',
  ]);
});

test('lists and headings without whitespace between blocks', () => {
  const md = '# Getting started guide\n\n- Install the dependencies first\n- Then build every package\n\nThat is all you need to do.';
  const segments = ['Getting started guide', 'Install the dependencies first', 'Then build every package', 'That is all you need to do.'];
  assert.deepEqual(highlights(md, segments), [
    'Getting started guide',
    'Install the dependencies first',
    'Then build every package',
    'That is all you need to do',
  ]);
});

test('a sentence spanning several nodes returns a range across them', () => {
  const segments = ['First ', 'half of the', ' sentence ends here.'];
  const span = locateSentence(segments, ['First half of the sentence ends here.'], 0);
  assert.deepEqual(span, { start: { segment: 0, offset: 0 }, end: { segment: 2, offset: 19 } });
});

test('repeated sentences highlight in reading order', () => {
  const sentences = ['Yes, that works fine.', 'Then try again later.', 'Yes, that works fine.'];
  const segments = ['Yes, that works fine. Then try again later. Yes, that works fine.'];
  const first = locateSentence(segments, sentences, 0)!;
  const third = locateSentence(segments, sentences, 2)!;
  assert.equal(first.start.offset, 0);
  assert.equal(third.start.offset, 44);
  assert.equal(covered(segments, third), 'Yes, that works fine');
});

test('the spoken code-block cue is not found, and later sentences still match', () => {
  const md = 'Here is the script you asked for.\n\n```ts\nconst a = 1;\n```\n\nRun it from the project root.';
  // Code block text is skipped by the DOM walker, so it never reaches the matcher.
  const segments = ['Here is the script you asked for.', 'Run it from the project root.'];
  const result = highlights(md, segments);
  assert.equal(result.length, 3);
  assert.equal(result[0], 'Here is the script you asked for');
  assert.equal(result[1], null, 'no highlight for the code cue');
  assert.equal(result[2], 'Run it from the project root');
});

test('falls back to the first words when the chunker rewrote part of the sentence', () => {
  const md = 'You can download the latest installer from https://example.com/downloads/latest right now.';
  const segments = ['You can download the latest installer from https://example.com/downloads/latest right now.'];
  const [span] = highlights(md, segments);
  assert.ok(span?.startsWith('You can download the latest installer'), String(span));
});

test('returns null instead of throwing for unknown text, bad indexes and empty content', () => {
  assert.equal(locateSentence(['Something else entirely.'], ['Nothing like it here.'], 0), null);
  assert.equal(locateSentence(['Text.'], ['Text.'], 5), null);
  assert.equal(locateSentence(['Text.'], ['Text.'], -1), null);
  assert.equal(locateSentence([], ['Text.'], 0), null);
  assert.equal(locateSentence(['   '], ['...'], 0), null);
});

test('a sentence that cannot be found does not move later matches', () => {
  const sentences = ['Totally missing sentence here.', 'Alpha beta gamma.'];
  const segments = ['Alpha beta gamma.'];
  assert.equal(covered(segments, locateSentence(segments, sentences, 1)), 'Alpha beta gamma');
});

test('unicode, RTL and CJK text', () => {
  const arabic = ['مرحبا ', 'بالعالم', '. كيف حالك اليوم؟'];
  assert.equal(covered(arabic, locateSentence(arabic, ['مرحبا بالعالم.', 'كيف حالك اليوم؟'], 1)), 'كيف حالك اليوم');
  const cjk = ['今天天气很好。我们去公园吧！'];
  assert.equal(covered(cjk, locateSentence(cjk, ['今天天气很好。', '我们去公园吧！'], 1)), '我们去公园吧');
  const accents = ['Ça va très bien, Ünal 😀 merci.'];
  assert.equal(covered(accents, locateSentence(accents, ['ça va TRÈS bien, ünal merci.'], 0)), 'Ça va très bien, Ünal 😀 merci');
});

test('astral characters keep the range on code-point boundaries', () => {
  const segments = ['Count 𝟙 then stop.'];
  const span = locateSentence(segments, ['Count 𝟙 then stop.'], 0)!;
  assert.equal(covered(segments, span), 'Count 𝟙 then stop');
});

test('isUnspokenElement skips code blocks, diagrams and controls but keeps inline code', () => {
  assert.equal(isUnspokenElement('PRE', 'DIV', false), true);
  assert.equal(isUnspokenElement('svg', 'DIV', false), true);
  assert.equal(isUnspokenElement('BUTTON', 'DIV', false), true);
  assert.equal(isUnspokenElement('CODE', 'DIV', false), true, 'fenced block from the syntax highlighter');
  assert.equal(isUnspokenElement('CODE', 'P', false), false, 'inline code is spoken');
  assert.equal(isUnspokenElement('CODE', 'LI', false), false);
  assert.equal(isUnspokenElement('SPAN', 'P', true), true, 'aria-hidden content');
  assert.equal(isUnspokenElement('STRONG', 'P', false), false);
});
