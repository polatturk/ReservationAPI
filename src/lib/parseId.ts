import { z } from 'zod';

/** URL param'ındaki id'yi doğrular; geçersizse ZodError fırlatır (→ 400 VALIDATION_ERROR). */
export function parseId(value: string | undefined): number {
  return z.coerce.number().int().positive().parse(value);
}
