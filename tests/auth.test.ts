import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import {
  request,
  app,
  prisma,
  registerUser,
  authHeader,
  cleanDb,
} from './helpers.js';

describe('auth', () => {
  beforeEach(cleanDb);
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('registers a new user → 201, token + user, no passwordHash leak', async () => {
    const { res } = await registerUser({ email: 'alice@test.dev' });
    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user.email).toBe('alice@test.dev');
    expect(res.body.user.role).toBe('CUSTOMER');
    expect(res.body.user).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(res.body)).not.toContain('password123');
  });

  it('rejects duplicate email → 409', async () => {
    await registerUser({ email: 'dup@test.dev' });
    const { res } = await registerUser({ email: 'dup@test.dev' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE');
  });

  it('rejects invalid payload (short password) → 400 VALIDATION_ERROR', async () => {
    const { res } = await registerUser({ password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('logs in with correct credentials → 200 + token', async () => {
    await registerUser({ email: 'login@test.dev', password: 'password123' });
    const res = await request(app).post('/api/auth/login').send({
      email: 'login@test.dev',
      password: 'password123',
    });
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
  });

  it('rejects wrong password → 401 INVALID_CREDENTIALS', async () => {
    await registerUser({ email: 'wrongpw@test.dev' });
    const res = await request(app).post('/api/auth/login').send({
      email: 'wrongpw@test.dev',
      password: 'wrongpassword',
    });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects unknown email with the same 401 (no user enumeration)', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'ghost@test.dev',
      password: 'password123',
    });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('GET /api/auth/me without token → 401', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('GET /api/auth/me with valid token → 200 + user', async () => {
    const { token } = await registerUser();
    const res = await request(app)
      .get('/api/auth/me')
      .set(authHeader(token));
    expect(res.status).toBe(200);
    expect(res.body.user).toHaveProperty('id');
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('GET /api/auth/me with tampered token → 401', async () => {
    const { token } = await registerUser();
    const res = await request(app)
      .get('/api/auth/me')
      .set(authHeader(`${token}x`));
    expect(res.status).toBe(401);
  });

  it('requireRole rejects a mismatched role with 403 (unit)', async () => {
    const { requireRole } = await import('../src/middleware/auth.js');
    const next = vi.fn();
    requireRole('ADMIN' as const)(
      { user: { id: 1, email: 'x@x.dev', role: 'CUSTOMER' } } as never,
      {} as never,
      next,
    );
    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
  });
});
