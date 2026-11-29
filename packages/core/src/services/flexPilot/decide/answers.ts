/**
 * Reading a decider's reply. Anything short of a complete, well-typed answer
 * set is a `MalformedDecision`: callers then fail closed (the gate asks)
 * instead of trusting a partial or wrong-typed answer. Error messages never
 * carry the reply body.
 */

import { MalformedDecision } from '../safety/riskScorer.js';
import { levelsOf, type DecisionAnswer, type DecisionQuestion } from './questions.js';

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A number in 0..max; booleans, strings and NaN are refused. */
function inRange(value: unknown, max = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) {
    throw new MalformedDecision('invalid decision value');
  }
  return value;
}

function field(row: Row, key: string): unknown {
  if (!(key in row)) throw new MalformedDecision(`missing ${key} in decision answer`);
  return row[key];
}

/** `{"answers": [...]}` from a model's text reply; a ```json fence around it is allowed. */
export function answerRows(raw: string): unknown[] {
  let text = raw.trim();
  if (text.startsWith('```') && text.endsWith('```') && text.length >= 6) {
    text = text.slice(3, -3).replace(/^json/i, '').trim();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new MalformedDecision('decision reply is not a JSON answers object');
  }
  if (!isRow(parsed) || !('answers' in parsed)) throw new MalformedDecision('decision reply is not a JSON answers object');
  if (!Array.isArray(parsed.answers)) throw new MalformedDecision('decision answers must be a list');
  return parsed.answers;
}

function probabilitiesOf(question: DecisionQuestion, raw: unknown): Record<string, number> {
  let entries: [string, unknown][];
  if (Array.isArray(raw)) {
    entries = raw.map((p) => {
      if (!isRow(p) || !('value' in p) || !('probability' in p)) throw new MalformedDecision('invalid probabilities');
      return [String(p.value), p.probability];
    });
  } else if (isRow(raw)) {
    entries = Object.entries(raw);
  } else {
    throw new MalformedDecision('invalid probabilities');
  }
  const out: Record<string, number> = Object.create(null);
  for (const [key, value] of entries) out[key] = inRange(value);
  if (question.kind === 'choice') {
    const keys = Object.keys(out);
    const options = new Set(question.options);
    if (keys.length !== options.size || keys.some((k) => !options.has(k))) throw new MalformedDecision('invalid choice probabilities');
  }
  return out;
}

/** The answers in question order, each checked against its question. */
export function readAnswers(questions: readonly DecisionQuestion[], rows: readonly unknown[], backend: string, latencyMs: number): DecisionAnswer[] {
  if (!rows.every((r) => isRow(r) && typeof r.name === 'string')) throw new MalformedDecision('invalid decision answer');
  const byName = new Map((rows as Row[]).map((r) => [r.name as string, r]));
  if (rows.length !== questions.length || byName.size !== rows.length || questions.some((q) => !byName.has(q.name))) {
    throw new MalformedDecision('incomplete or duplicate decision answers');
  }
  return questions.map((q) => {
    const row = byName.get(q.name)!;
    if (('type' in row ? row.type : q.kind) !== q.kind) throw new MalformedDecision(`refusal or wrong type for ${q.name}`);
    const answer: DecisionAnswer = { name: q.name, kind: q.kind, latencyMs, backend };
    if (q.kind === 'predicate') {
      answer.probability = inRange(field(row, 'probability'));
    } else if (q.kind === 'choice') {
      const choice = field(row, 'choice');
      if (typeof choice !== 'string' || !q.options?.includes(choice)) throw new MalformedDecision('unknown choice');
      answer.choice = choice;
    } else {
      answer.score = inRange(field(row, 'score'), levelsOf(q) - 1);
    }
    if (row.probabilities !== undefined && row.probabilities !== null) answer.probabilities = probabilitiesOf(q, row.probabilities);
    if (row.confidence !== undefined && row.confidence !== null) answer.confidence = inRange(row.confidence);
    return answer;
  });
}

/** The answer to `name`, if the set has one. */
export function answerFor(answers: readonly DecisionAnswer[], name: string): DecisionAnswer | undefined {
  return answers.find((a) => a.name === name);
}
