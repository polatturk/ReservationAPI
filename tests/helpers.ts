import request from 'supertest';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

export { app, prisma, request };

let counter = 0;

/** Her çağrıda benzersiz e-posta üretir. */
export function uniqueEmail(): string {
  counter += 1;
  return `user${Date.now()}_${counter}@test.dev`;
}

/** Yeni kullanıcı kaydeder; response, token ve user döner. */
export async function registerUser(
  overrides: Partial<{ email: string; password: string; name: string }> = {},
): Promise<{ res: request.Response; token: string; user: { id: number; email: string } }> {
  const payload = {
    email: uniqueEmail(),
    password: 'password123',
    name: 'Test User',
    ...overrides,
  };
  const res = await request(app).post('/api/auth/register').send(payload);
  return { res, token: res.body.token as string, user: res.body.user };
}

/** Authorization başlığı üretir. */
export function authHeader(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

/** Tüm tabloları temizler (foreign key sırasına dikkat). */
export async function cleanDb(): Promise<void> {
  await prisma.appointment.deleteMany();
  await prisma.service.deleteMany();
  await prisma.business.deleteMany();
  await prisma.user.deleteMany();
}
