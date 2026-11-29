import { z } from 'zod';

export const createAppointmentSchema = z.object({
  businessId: z.number().int().positive(),
  serviceId: z.number().int().positive(),
  startsAt: z.coerce.date(),
});

export const availabilityQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
  serviceId: z.coerce.number().int().positive(),
});

export const businessAppointmentsQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD')
    .optional(),
});
