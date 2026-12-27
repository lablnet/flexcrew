import { describe, expect, it } from 'vitest';
import { incognitoView, type IncognitoInput } from './incognito.js';

const fresh: IncognitoInput = { mode: 'build', incognito: false, empty: true, processing: false, remote: false };

describe('incognitoView', () => {
  it('offers incognito only for an empty Code, Cowork or Chat chat', () => {
    expect(incognitoView(fresh).canStart).toBe(true);
    expect(incognitoView({ ...fresh, mode: 'chat' }).canStart).toBe(true);
    expect(incognitoView({ ...fresh, mode: 'cowork' }).canStart).toBe(true);
    expect(incognitoView({ ...fresh, mode: 'design' }).canStart).toBe(false);
    expect(incognitoView({ ...fresh, empty: false }).canStart).toBe(false);
    expect(incognitoView({ ...fresh, processing: true }).canStart).toBe(false);
    expect(incognitoView({ ...fresh, remote: true }).canStart).toBe(false);
  });
  it('lets an empty incognito chat go back, but not one that has started', () => {
    expect(incognitoView({ ...fresh, incognito: true })).toEqual({ active: true, canStart: false, canLeave: true });
    expect(incognitoView({ ...fresh, incognito: true, empty: false })).toEqual({ active: true, canStart: false, canLeave: false });
  });
});
