import type { RequestHandler } from 'express';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated } from '../../../core/middleware/validateZod.js';
import type { ProviderId } from '../../../core/ports/modelFactory.js';
import type { ProviderKeyService } from '../service/providerKeyService.js';
import type { ProviderParams, SaveKeyBody } from '../validations/index.js';

export function createProviderKeyController(service: ProviderKeyService): Record<'list' | 'save' | 'remove', RequestHandler> {
  return {
    list: async (req, res) => { res.json({ keys: await service.list(currentUser(req).id) }); },
    save: async (req, res) => {
      const { params, body } = getValidated<ProviderParams, unknown, SaveKeyBody>(req);
      await service.save(currentUser(req).id, params.provider as ProviderId, body);
      res.status(204).end();
    },
    remove: async (req, res) => {
      const { params } = getValidated<ProviderParams>(req);
      await service.remove(currentUser(req).id, params.provider as ProviderId);
      res.status(204).end();
    },
  };
}
