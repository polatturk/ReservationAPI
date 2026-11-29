import type { RequestHandler } from 'express';
import type { ZodSchema } from 'zod';

/**
 * Zod şemasıyla request body veya query'yi doğrular.
 * Başarılı parse → req[target] parse edilmiş değerle değiştirilir.
 * Başarısız → ZodError errorHandler'a gider (400 VALIDATION_ERROR).
 */
export function validate(
  schema: ZodSchema,
  target: 'body' | 'query' = 'body',
): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req[target]);
    if (!result.success) {
      next(result.error);
      return;
    }
    Reflect.set(req, target, result.data);
    next();
  };
}
