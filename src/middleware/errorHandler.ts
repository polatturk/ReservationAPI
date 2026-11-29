import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '@prisma/client';
import { HttpError } from '../lib/httpError.js';

/**
 * Bir hatanın PostgreSQL exclusion constraint ihlali (code 23P01) olup olmadığını
 * tespit eder. Prisma bu tür hataları bazen PrismaClientKnownRequestError içine
 * sarar, bazen doğrudan fırlatır — her iki durumu da kapsarız.
 */
function isExclusionViolation(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as {
    code?: string;
    message?: string;
    cause?: { code?: string };
    meta?: { databaseMessage?: string };
  };
  if (e.code === '23P01') return true;
  if (e.cause?.code === '23P01') return true;
  // Prisma constraint ihlallerini P2004 altında sarabilir; gerçek mesaj meta'da.
  if (e.meta?.databaseMessage?.includes('appointment_no_overlap')) return true;
  if (e.message?.includes('appointment_no_overlap')) return true;
  return false;
}

function respond(
  res: import('express').Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): void {
  const body: { error: { code: string; message: string; details?: unknown } } = {
    error: { code, message },
  };
  if (details !== undefined) body.error.details = details;
  res.status(status).json(body);
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    respond(res, err.status, err.code, err.message);
    return;
  }

  // express.json() parse hatası (hatalı JSON body) → 400.
  if (err instanceof SyntaxError && (err as { status?: number }).status === 400) {
    respond(res, 400, 'INVALID_JSON', 'Request body is not valid JSON');
    return;
  }

  if (err instanceof ZodError) {
    respond(res, 400, 'VALIDATION_ERROR', 'Validation failed', err.flatten().fieldErrors);
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      respond(res, 409, 'DUPLICATE', 'Resource already exists');
      return;
    }
    if (err.code === 'P2025') {
      respond(res, 404, 'NOT_FOUND', 'Resource not found');
      return;
    }
  }

  // Randevu çakışması: DB'deki EXCLUDE constraint ihlali → 409 SLOT_TAKEN.
  // Uygulama katmanında race condition'a gerek yok; veritabanı son hakemdir.
  if (isExclusionViolation(err)) {
    respond(res, 409, 'SLOT_TAKEN', 'Time slot is no longer available');
    return;
  }

  console.error('Unhandled error:', err);
  respond(res, 500, 'INTERNAL', 'Internal server error');
};
