import { describe, expect, it } from 'vitest';
import type { PilotElementEntry } from '../../../src/services/flexPilot/desktop/elementTable.js';
import type { PilotElement } from '../../../src/services/flexPilot/grammar/types.js';
import { matchTarget, targetWords } from '../../../src/services/flexPilot/grounding/targetMatch.js';
import { namedTargetRequest } from '../../../src/services/flexPilot/grounding/targetRequest.js';

let next = 0;
function entry(element: PilotElement & { x: number; y: number; w: number; h: number }): PilotElementEntry {
  const { x, y, w, h, ...rest } = element;
  return { n: ++next, element: { ...rest, bounds: { x, y, w, h } }, centre: { x: Math.round(x + w / 2), y: Math.round(y + h / 2) } };
}

// The reference's fixture, without values: Flex Pilot never reads what a field holds.
const FIXTURE = [
  entry({ role: 'AXStaticText', title: 'Fixture', x: 907, y: 526, w: 54, h: 20 }),
  entry({ role: 'AXTextField', placeholder: 'Search', id: 'search-field', x: 907, y: 558, w: 259, h: 20 }),
  entry({ role: 'AXButton', label: 'Search', id: 'search-button', x: 1172, y: 558, w: 57, h: 20 }),
  entry({ role: 'AXStaticText', id: 'result-label', x: 907, y: 590, w: 120, h: 15 }),
  entry({ role: 'AXButton', title: 'Jev result 1', id: 'result-1', x: 907, y: 612, w: 90, h: 16 }),
  entry({ role: 'AXButton', title: 'Jev result 2', id: 'result-2', x: 907, y: 632, w: 90, h: 16 }),
  entry({ role: 'AXButton', title: 'Jev result 3', id: 'result-3', x: 907, y: 652, w: 90, h: 16 }),
];
const id = (target: string, entries = FIXTURE) => matchTarget(target, entries)?.entry.element.id ?? null;

describe('matchTarget', () => {
  it('finds a control by name and kind, counts ordinals in reading order, and misses what is not there', () => {
    expect(id('search field')).toBe('search-field');
    expect(id('the Search button')).toBe('search-button');
    expect(id('second result')).toBe('result-2');
    expect(id('the second result in the list')).toBe('result-2');
    expect(id('last result')).toBe('result-3');
    expect(id('tenth result')).toBeNull();
    expect(id('send button')).toBeNull();
  });

  const popover = () => [
    entry({ role: 'AXButton', title: 'Archive', id: 'popover-archive', layer: 'popover', x: 300, y: 400, w: 80, h: 20 }),
    entry({ role: 'AXButton', title: 'Keep', layer: 'popover', x: 300, y: 430, w: 80, h: 20 }),
    entry({ role: 'AXButton', title: 'Archive', id: 'window-archive', x: 300, y: 300, w: 80, h: 20 }),
  ];

  it('prefers the control in an open popover over the same name behind it, else the higher one', () => {
    expect(id('archive', popover())).toBe('popover-archive');
    const plain = popover().map((e) => ({ ...e, element: { ...e.element, layer: undefined } }));
    expect(id('archive', plain)).toBe('window-archive');
  });

  it('lets a better match behind win over a weaker one on top', () => {
    const els = [
      entry({ role: 'AXMenuItem', title: 'Rename', layer: 'menu', x: 1, y: 1, w: 50, h: 20 }),
      entry({ role: 'AXButton', title: 'Archive', x: 1, y: 100, w: 50, h: 20 }),
    ];
    expect(matchTarget('archive', els)?.entry.element.title).toBe('Archive');
  });

  it('never matches a control without size, and needs the asked closeness', () => {
    expect(matchTarget('archive', [entry({ role: 'AXButton', title: 'Archive', x: 1, y: 1, w: 0, h: 20 })])).toBeNull();
    const send = [entry({ role: 'AXButton', title: 'Send later', x: 1, y: 1, w: 50, h: 20 })];
    expect(matchTarget('send now', send)?.score).toBe(0.5);
    expect(matchTarget('send now', send, 0.75)).toBeNull();
  });

  it('reads words without case or a plural s', () => {
    expect(targetWords('The RESULTS, glass')).toEqual(['the', 'result', 'glass']);
  });
});

describe('namedTargetRequest', () => {
  it('reads a click or a show of one short name', () => {
    expect(namedTargetRequest('click Send')).toEqual({ action: 'press', target: 'Send' });
    expect(namedTargetRequest('Please click on the search field.')).toEqual({ action: 'press', target: 'the search field' });
    expect(namedTargetRequest('tap "Save as PDF"')).toEqual({ action: 'press', target: 'Save as PDF' });
    expect(namedTargetRequest('where is the Share button?')).toEqual({ action: 'point', target: 'the Share button' });
    expect(namedTargetRequest('show me the second result please')).toEqual({ action: 'point', target: 'the second result' });
  });

  it('leaves tasks, places, keys and vague words to the model', () => {
    for (const text of [
      'click Send and then close the window',
      'click on the button in the sidebar',
      'click 300 400',
      'press cmd+n',
      'click #4',
      'click it',
      'click the big blue button at the very top',
      'open Notes',
      'click Send\nclick Save',
    ]) {
      expect(namedTargetRequest(text)).toBeNull();
    }
  });
});
