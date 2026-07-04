import type { RequestHandler } from 'express';
import type { HealthService } from '../service/healthService.js';

export interface HealthController {
  live: RequestHandler;
  ready: RequestHandler;
}

export function createHealthController(service: HealthService): HealthController {
  return {
    live: (_req, res) => {
      res.json(service.liveness());
    },
    ready: async (_req, res) => {
      const report = await service.readiness();
      res.status(report.status === 'ok' ? 200 : 503).json(report);
    },
  };
}
