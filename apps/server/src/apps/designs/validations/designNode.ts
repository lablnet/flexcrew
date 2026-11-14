import { z } from 'zod';

export const designNodeSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(120),
  kind: z.enum(['frame', 'card', 'button', 'text']),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().min(1).max(10_000),
  height: z.number().finite().min(1).max(10_000),
  fill: z.string().max(40),
  textColor: z.string().max(40),
  label: z.string().max(1000),
  radius: z.number().finite().min(0).max(256),
  /** Id of a frame this layer opens when clicked in the exported prototype. */
  link: z.string().max(100).optional(),
  /** Entrance animation played in the exported prototype. */
  animation: z.enum(['none', 'fade', 'slide-up', 'pop', 'pulse']).optional(),
});
