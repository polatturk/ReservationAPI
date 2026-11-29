import { z } from 'zod';

export const createBusinessSchema = z
  .object({
    name: z.string().min(1),
    openHour: z.number().int().min(0).max(23).default(9),
    closeHour: z.number().int().min(1).max(24).default(17),
  })
  .refine((data) => data.closeHour > data.openHour, {
    message: 'closeHour must be greater than openHour',
  });

export const createServiceSchema = z.object({
  name: z.string().min(1),
  durationMinutes: z.number().int().min(1).max(480),
  priceCents: z.number().int().min(0),
});
