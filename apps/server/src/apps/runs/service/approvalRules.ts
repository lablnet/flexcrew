import type { Database } from '../../../core/ports/database.js';

/**
 * Tools whose approval may be remembered. Running commands, deleting files and calling connectors always ask:
 * what they do depends on the arguments, which a rule on the tool name cannot judge.
 */
export const ALWAYS_ALLOWABLE_TOOLS: readonly string[] = ['write_file'];
export const ALWAYS_ALLOW = 'allow-always';

export const canAlwaysAllow = (tool: string): boolean => ALWAYS_ALLOWABLE_TOOLS.includes(tool);

export class ApprovalRules {
  constructor(private readonly db: Database) {}

  async has(userId: string, tool: string): Promise<boolean> {
    if (!canAlwaysAllow(tool)) return false;
    const rows = await this.db.query(`select 1 from public.approval_rules where user_id = $1 and tool = $2`, [userId, tool]);
    return rows.length > 0;
  }

  async add(userId: string, tool: string): Promise<void> {
    if (!canAlwaysAllow(tool)) return;
    await this.db.query(`insert into public.approval_rules (user_id, tool) values ($1, $2) on conflict do nothing`, [userId, tool]);
  }

  async list(userId: string): Promise<string[]> {
    const rows = await this.db.query<{ tool: string }>(`select tool from public.approval_rules where user_id = $1 order by tool`, [userId]);
    return rows.map((r) => r.tool);
  }

  async remove(userId: string, tool: string): Promise<void> {
    await this.db.query(`delete from public.approval_rules where user_id = $1 and tool = $2`, [userId, tool]);
  }
}
