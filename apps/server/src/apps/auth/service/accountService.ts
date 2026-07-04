import { ApiError } from '../../../core/errors/ApiError.js';
import type { AuthUser } from '../../../core/ports/auth.js';
import type { Database } from '../../../core/ports/database.js';
import type { IdentityAdmin } from '../../../core/ports/identityAdmin.js';
import type { WorkspaceFs } from '../../../core/ports/workspaceFs.js';
import { exportChats, listProviders, listWorkspaceIds } from '../model/accountModel.js';
import { upsertProfile } from '../model/profileModel.js';

export class AccountService {
  constructor(private readonly db: Database, private readonly fs: WorkspaceFs, private readonly admin: IdentityAdmin) {}

  /** Everything the user owns, as portable JSON. Provider keys are listed by last four characters only. */
  async export(user: AuthUser): Promise<Record<string, unknown>> {
    const profile = await upsertProfile(this.db, user);
    const workspaces = [];
    for (const workspace of await listWorkspaceIds(this.db, user.id)) {
      workspaces.push({ ...workspace, files: await this.fs.list(`${user.id}/${workspace.id}`) });
    }
    return {
      exportedAt: new Date().toISOString(),
      profile,
      providers: await listProviders(this.db, user.id),
      chats: await exportChats(this.db, user.id),
      workspaces,
    };
  }

  /**
   * Permanently deletes the account: stored files first (the database cannot remove objects), then the identity,
   * whose removal cascades to every owned row. Re-typing the email guards against accidental clicks.
   */
  async delete(user: AuthUser, confirmEmail: string): Promise<void> {
    if (!this.admin.enabled) throw new ApiError('Account deletion is not configured on this server', 501, 'not_configured');
    if (!user.email || confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) throw ApiError.badRequest('Type your email address to confirm');

    for (const workspace of await listWorkspaceIds(this.db, user.id)) await this.fs.removeAll(`${user.id}/${workspace.id}`);
    await this.fs.removeAll(`attachments/${user.id}`);
    await this.admin.deleteUser(user.id);
  }
}
