import { describe, expect, it } from 'vitest';
import { alternateEnterAction, queueHintFor } from './useQueueingComposer.js';

const fn = () => true;

describe('what ⌥/Alt+Enter does', () => {
  it('queues where Enter joins the running turn', () => {
    expect(alternateEnterAction({ steerAvailable: true, submitAddsToTurn: true, addToTurn: fn, queueMessage: fn })).toBe('queue');
    expect(queueHintFor({ steerAvailable: true, submitAddsToTurn: true, addToTurn: fn, queueMessage: fn }))
      .toBe('Add to this turn (Enter) · Add to queue (⌥/Alt+Enter) · Send now (⌘/Ctrl+Enter)');
  });

  it('joins the running turn where Enter queues', () => {
    expect(alternateEnterAction({ steerAvailable: true, submitAddsToTurn: false, addToTurn: fn, queueMessage: fn })).toBe('add-to-turn');
    expect(queueHintFor({ steerAvailable: true, addToTurn: fn }))
      .toBe('Add to queue (Enter) · Add to this turn (⌥/Alt+Enter) · Send now (⌘/Ctrl+Enter)');
  });

  it('keeps its normal meaning where the host cannot add to a turn', () => {
    expect(alternateEnterAction({ steerAvailable: false, submitAddsToTurn: true, addToTurn: fn, queueMessage: fn })).toBeNull();
    expect(alternateEnterAction({ steerAvailable: true, submitAddsToTurn: true, addToTurn: fn })).toBeNull();
    expect(queueHintFor({})).toBe('Add to queue (Enter) · Send now (⌘/Ctrl+Enter)');
  });
});
