import type { Role } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      /** requireAuth middleware'i tarafından doldurulur. */
      user?: { id: number; email: string; role: Role };
    }
  }
}

export {};
