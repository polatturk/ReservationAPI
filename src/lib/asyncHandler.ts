import type { Request, RequestHandler, Response, NextFunction } from 'express';

/** Express 4 async handler'larından fırlayan hataları errorHandler'a iletir. */
export type AsyncRequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<unknown>;

export function asyncHandler(fn: AsyncRequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
