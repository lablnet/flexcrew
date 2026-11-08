/** The FlexCrew account on this computer, as the windows see it. The token itself never leaves the main process. */
export interface AccountState {
  /** The web and API addresses are set, so signing in can be offered at all. */
  configured: boolean;
  /** The system keyring can keep the token. Without it the user stays signed out rather than saving it in the clear. */
  canStoreToken: boolean;
  signedIn: boolean;
  email: string | null;
  /** The browser was opened and the app is waiting for it to come back. */
  waiting: boolean;
  /** The last thing that went wrong, for the user to read. Cleared by the next attempt. */
  error: string | null;
}
