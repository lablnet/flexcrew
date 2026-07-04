/** Privileged identity operations (service-role). Only account deletion needs it. */
export interface IdentityAdmin {
  readonly enabled: boolean;
  /** Permanently removes the user from the identity provider; owned rows cascade in the database. */
  deleteUser(userId: string): Promise<void>;
}
