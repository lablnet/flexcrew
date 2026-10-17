import { assertPrivateCapability } from '@flexcrew/core/services/privacy/runtime.js';

/** Routes which launch or control external programs cannot inherit a browser/shell exception. */
export function assertPrivateIpcChannel(channel: string): void {
  if (/^(remote:|desktop-control:|skill-recorder:|chrome-bridge:)/.test(channel)
    || /^settings:(?:test-connector|authorize-connector|local-agents|connect-local-agent|install-native-runtime|install-local-native-runtime)$/.test(channel)
    || /^voice:(?:openai-realtime|gemini-live|download)/.test(channel)) {
    assertPrivateCapability('This integration');
  }
}
