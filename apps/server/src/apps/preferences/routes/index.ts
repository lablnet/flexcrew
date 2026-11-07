import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../../../core/container.js';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { ApprovalRules } from '../../runs/service/approvalRules.js';
import { getValidated, validateZod } from '../../../core/middleware/validateZod.js';

interface PrefsRow {
  system_prompt: string;
  max_steps: number;
  private_mode_default: boolean;
  auto_title_enabled: boolean;
  approval_mode: 'ask' | 'smart' | 'auto';
  updated_at: Date | string;
}

const DEFAULTS = {
  systemPrompt: '',
  maxSteps: 12,
  privateModeDefault: false,
  autoTitleEnabled: true,
  approvalMode: 'ask' as const,
};

const updateBody = z.object({
  systemPrompt: z.string().max(8000).optional(),
  maxSteps: z.number().int().min(1).max(50).optional(),
  privateModeDefault: z.boolean().optional(),
  autoTitleEnabled: z.boolean().optional(),
  approvalMode: z.enum(['ask', 'smart', 'auto']).optional(),
});

/** Per-user agent & generation preferences (`/api/preferences`). */
export function createPreferencesRouter(container: Container): Router {
  const { db } = container;
  const router = Router();

  router.get('/', async (req, res) => {
    const [row] = await db.query<PrefsRow>(
      `select system_prompt, max_steps, private_mode_default, auto_title_enabled, approval_mode, updated_at from public.user_preferences where user_id = $1`,
      [currentUser(req).id],
    );
    if (!row) { res.json(DEFAULTS); return; }
    res.json({
      systemPrompt: row.system_prompt,
      maxSteps: row.max_steps,
      privateModeDefault: row.private_mode_default,
      autoTitleEnabled: row.auto_title_enabled,
      approvalMode: row.approval_mode,
    });
  });

  router.put('/', validateZod({ body: updateBody }), async (req, res) => {
    const { body } = getValidated<unknown, unknown, z.infer<typeof updateBody>>(req);
    const [row] = await db.query<PrefsRow>(
      `insert into public.user_preferences (user_id, system_prompt, max_steps, private_mode_default, auto_title_enabled, approval_mode)
       values ($1, $2, $3, $4, $5, $10)
       on conflict (user_id) do update
         set system_prompt = coalesce($6, public.user_preferences.system_prompt),
             max_steps = coalesce($7, public.user_preferences.max_steps),
             private_mode_default = coalesce($8, public.user_preferences.private_mode_default),
             auto_title_enabled = coalesce($9, public.user_preferences.auto_title_enabled),
             approval_mode = coalesce($11, public.user_preferences.approval_mode),
             updated_at = now()
       returning system_prompt, max_steps, private_mode_default, auto_title_enabled, approval_mode, updated_at`,
      [
        currentUser(req).id,
        body.systemPrompt ?? DEFAULTS.systemPrompt,
        body.maxSteps ?? DEFAULTS.maxSteps,
        body.privateModeDefault ?? DEFAULTS.privateModeDefault,
        body.autoTitleEnabled ?? DEFAULTS.autoTitleEnabled,
        body.systemPrompt ?? null,
        body.maxSteps ?? null,
        body.privateModeDefault ?? null,
        body.autoTitleEnabled ?? null,
        body.approvalMode ?? DEFAULTS.approvalMode,
        body.approvalMode ?? null,
      ],
    );
    res.json({
      systemPrompt: row.system_prompt,
      maxSteps: row.max_steps,
      privateModeDefault: row.private_mode_default,
      autoTitleEnabled: row.auto_title_enabled,
      approvalMode: row.approval_mode,
    });
  });

  const rules = new ApprovalRules(db);
  router.get('/approval-rules', async (req, res, next) => {
    try { res.json({ tools: await rules.list(currentUser(req).id) }); } catch (error) { next(error); }
  });
  router.delete('/approval-rules/:tool', async (req, res, next) => {
    try { await rules.remove(currentUser(req).id, String(req.params.tool)); res.status(204).end(); } catch (error) { next(error); }
  });

  return router;
}
