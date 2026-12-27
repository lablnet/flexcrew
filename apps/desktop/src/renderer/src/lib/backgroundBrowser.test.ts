import { describe, expect, it } from 'vitest';
import { backgroundBrowserChip } from './backgroundBrowser.js';

const base = { sessionName: 'chat', open: true, url: 'https://example.com/a', title: 'A', inView: false, paused: false };

describe('backgroundBrowserChip', () => {
  it('shows nothing when the chat has no page or the pane already shows it', () => {
    expect(backgroundBrowserChip(null)).toBeNull();
    expect(backgroundBrowserChip({ ...base, open: false })).toBeNull();
    expect(backgroundBrowserChip({ ...base, inView: true })).toBeNull();
    expect(backgroundBrowserChip({ ...base, inView: true, waitingForUser: { kind: 'login', message: 'Sign in.' } })).toBeNull();
  });

  it('always tells the user a browser is working out of view', () => {
    const chip = backgroundBrowserChip(base)!;
    expect(chip.label).toBe('Browser working in the background');
    expect(chip.detail).toContain('example.com');
    expect(chip.needsAttention).toBe(false);
  });

  it('asks for the user when a sign-in or verification is waiting, or the page is paused', () => {
    const waiting = { kind: 'login' as const, message: 'This page needs you to sign in.' };
    expect(backgroundBrowserChip({ ...base, waitingForUser: waiting })).toMatchObject({ needsAttention: true, label: 'Browser needs you: sign in' });
    expect(backgroundBrowserChip({ ...base, waitingForUser: { ...waiting, kind: 'captcha' } })!.label).toBe('Browser needs you: verification');
    expect(backgroundBrowserChip({ ...base, paused: true })).toMatchObject({ needsAttention: true, label: 'Background browser paused' });
  });

  it('says the agent is waiting when the user has control and the pane is closed', () => {
    expect(backgroundBrowserChip({ ...base, controller: 'user' })).toMatchObject({ needsAttention: true, label: 'Agent is waiting for the browser' });
    expect(backgroundBrowserChip({ ...base, controller: 'agent' })!.needsAttention).toBe(false);
  });

  it('copes with a page that has no address yet', () => {
    expect(backgroundBrowserChip({ ...base, url: '' })!.detail).toContain('using the browser out of view');
  });
});
