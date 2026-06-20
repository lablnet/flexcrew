import { z } from 'zod';
import { getFlexCrewEnv } from '../config/env.js';

export const vmProviderSchema = z.enum(['native', 'docker', 'lima', 'auto']);
export const vmImageSchema = z.string().trim().min(1).max(256).regex(/^[a-zA-Z0-9][a-zA-Z0-9._/:@-]*$/);
export const vmInstanceSchema = z.string().trim().min(1).max(100).regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/);
export const vmEnvironmentSchema = z.array(z.string().max(8192).regex(/^[A-Za-z_][A-Za-z0-9_]*=[^\x00\r\n]*$/)).max(100);

/** Host-owned configuration only; values are never interpolated into a host shell. */
export function getVmConfiguration() {
  return {
    provider: vmProviderSchema.parse(getFlexCrewEnv('VM_PROVIDER') ?? 'native'),
    image: vmImageSchema.parse(getFlexCrewEnv('VM_DOCKER_IMAGE') ?? 'node:20-alpine'),
    instance: vmInstanceSchema.parse(getFlexCrewEnv('VM_LIMA_INSTANCE') ?? 'flexcrew'),
    environment: vmEnvironmentSchema.parse(JSON.parse(getFlexCrewEnv('VM_ENVIRONMENT') ?? '[]') as unknown),
  };
}
