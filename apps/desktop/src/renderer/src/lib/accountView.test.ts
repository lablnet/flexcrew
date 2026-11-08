import { describe, expect, it } from 'vitest';
import { accountView } from './accountView.js';
import type { AccountState } from '../../../shared/types/account.js';

const base: AccountState = { configured: true, canStoreToken: true, signedIn: false, email: null, waiting: false, error: null };

describe('accountView', () => {
  it('offers Continue in browser when signed out', () => {
    expect(accountView(base).action).toEqual({ kind: 'sign-in', label: 'Continue in browser' });
  });
  it('offers Cancel while waiting for the browser', () => {
    expect(accountView({ ...base, waiting: true }).action?.kind).toBe('cancel');
  });
  it('shows who is signed in and offers Sign out', () => {
    const v = accountView({ ...base, signedIn: true, email: 'me@example.com' });
    expect(v.headline).toBe('Signed in as me@example.com');
    expect(v.action?.kind).toBe('sign-out');
  });
  it('offers nothing without a cloud address or a keyring, and says why', () => {
    expect(accountView({ ...base, configured: false }).action).toBeNull();
    const v = accountView({ ...base, canStoreToken: false });
    expect(v.action).toBeNull();
    expect(v.error).toMatch(/keyring/);
  });
  it('passes a failure message through', () => {
    expect(accountView({ ...base, error: 'The browser could not be opened.' }).error).toBe('The browser could not be opened.');
  });
});
