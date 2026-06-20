import { z } from 'zod';
import { vmProviderSchema, vmImageSchema, vmInstanceSchema, vmEnvironmentSchema } from '../../execution/vmConfiguration.js';

export const vmEnvironmentProfileSchema = z.object({
  id: z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).default(''),
  provider: vmProviderSchema.default('native'),
  image: vmImageSchema.default('node:20-alpine'),
  instance: vmInstanceSchema.default('flexcrew'),
  environment: vmEnvironmentSchema.default([]),
  kvmRunner: z.string().max(4096).default(''),
  vzRunner: z.string().max(4096).default(''),
  signingTeamId: z.union([z.literal(''), z.string().regex(/^[A-Z0-9]{10}$/)]).default(''),
  releaseUrl: z.union([z.literal(''), z.url().refine(value => new URL(value).protocol === 'https:', 'Image release URL must use HTTPS.')]).default(''),
});
export type VmEnvironmentProfile = z.infer<typeof vmEnvironmentProfileSchema>;

interface VmPreferences {
  vmEnvironments: VmEnvironmentProfile[];
  vmActiveEnvironmentId: string | null;
  vmProvider: VmEnvironmentProfile['provider'];
  vmDockerImage: string;
  vmLimaInstance: string;
  vmEnvironment: string[];
  vmKvmRunner: string;
  vmVzRunner: string;
  vmReleaseUrl: string;
}

/** Preserve single-provider installations until the first explicit environment save. */
export function listVmEnvironments(preferences: VmPreferences): VmEnvironmentProfile[] {
  if (preferences.vmEnvironments.length) return preferences.vmEnvironments;
  return [{
    id: 'default', name: 'Default environment', description: '', provider: preferences.vmProvider,
    image: preferences.vmDockerImage, instance: preferences.vmLimaInstance, environment: preferences.vmEnvironment,
    kvmRunner: preferences.vmKvmRunner, vzRunner: preferences.vmVzRunner, releaseUrl: preferences.vmReleaseUrl, signingTeamId: '',
  }];
}

export function activeVmEnvironment(preferences: VmPreferences): VmEnvironmentProfile {
  const environments = listVmEnvironments(preferences);
  const selected = environments.find(item => item.id === (preferences.vmActiveEnvironmentId ?? 'default'));
  if (!selected) throw new Error('The active VM environment no longer exists. Choose an environment in Settings.');
  return selected;
}

export const vmProviderLabels: Record<VmEnvironmentProfile['provider'], string> = {
  native: 'OS native', docker: 'Docker', lima: 'Lima', auto: 'Automatic',
};
