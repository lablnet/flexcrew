import { describe, expect, it } from 'vitest';
import { enableCopy, syncHealthy, syncLabel, syncRecovery } from './chatSyncView.js';
import type { ChatSyncInfo } from '../../../shared/types/chatSync.js';

const info = (over: Partial<ChatSyncInfo>): ChatSyncInfo => ({ place: 'cloud', status: 'synced', canChoose: true, ...over });

describe('chat sync view', () => {
  it('labels each place and status', () => {
    expect(syncLabel(info({ place: 'device', status: null }))).toBe('This device only');
    expect(syncLabel(info({ status: 'offline' }))).toMatch(/Offline/);
    expect(syncLabel(info({ place: 'unavailable', status: null, canChoose: false }))).toBe('');
  });
  it('treats only failures as unhealthy', () => {
    expect(syncHealthy(info({}))).toBe(true);
    expect(syncHealthy(info({ status: 'error' }))).toBe(false);
    expect(syncHealthy(info({ place: 'device', status: null }))).toBe(false);
  });
  it('says what an upload sends, with the count', () => {
    expect(enableCopy(0)).toMatch(/New messages/);
    expect(enableCopy(1)).toContain('1 message ');
    expect(enableCopy(1200)).toContain('1,200 messages');
    expect(enableCopy(3)).toMatch(/Files, images and tool output stay/);
  });
  it('offers the right recovery', () => {
    expect(syncRecovery(info({ status: 'held-elsewhere' }))?.kind).toBe('take-over');
    expect(syncRecovery(info({ status: 'error' }))?.kind).toBe('retry');
    expect(syncRecovery(info({ status: 'synced' }))).toBeNull();
    expect(syncRecovery(info({ place: 'device', status: null }))).toBeNull();
  });
});
