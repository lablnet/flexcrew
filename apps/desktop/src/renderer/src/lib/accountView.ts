import type { AccountState } from '../../../shared/types/account.js';

/** What the Account section shows and which button it offers. All wording lives here, not in the component. */
export interface AccountView {
  headline: string;
  detail: string;
  action: { kind: 'sign-in' | 'cancel' | 'sign-out'; label: string } | null;
  error: string | null;
}

export function accountView(state: AccountState | null): AccountView {
  if (!state) return { headline: 'Account', detail: 'Loading…', action: null, error: null };
  if (!state.configured) {
    return { headline: 'Not set up in this build', detail: 'This copy of FlexCrew has no cloud address, so everything stays on this computer.', action: null, error: state.error };
  }
  if (state.signedIn) {
    return {
      headline: state.email ? `Signed in as ${state.email}` : 'Signed in',
      detail: 'Plain chats sync with your account. Code, Cowork, Design and other chats stay on this computer unless you turn on Sync with cloud for a chat.',
      action: { kind: 'sign-out', label: 'Sign out' }, error: state.error,
    };
  }
  if (state.waiting) {
    return { headline: 'Waiting for your browser…', detail: 'Finish signing in in the browser, then come back here. This takes you straight back to FlexCrew.', action: { kind: 'cancel', label: 'Cancel' }, error: state.error };
  }
  return {
    headline: 'Not signed in',
    detail: 'Sign in to keep plain chats in your account and read them on the web. Signing in never uploads your other chats.',
    action: state.canStoreToken ? { kind: 'sign-in', label: 'Continue in browser' } : null,
    error: state.canStoreToken ? state.error : (state.error ?? 'Your system keyring is not available, so a sign-in could not be kept safely.'),
  };
}
