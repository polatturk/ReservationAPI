import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  request,
  app,
  prisma,
  registerUser,
  authHeader,
  cleanDb,
} from './helpers.js';

async function createBusiness(token: string, name = 'Test Business') {
  return request(app)
    .post('/api/businesses')
    .set(authHeader(token))
    .send({ name });
}

async function createService(
  token: string,
  businessId: number,
  body: Record<string, unknown> = {
    name: 'Haircut',
    durationMinutes: 30,
    priceCents: 25000,
  },
) {
  return request(app)
    .post(`/api/businesses/${businessId}/services`)
    .set(authHeader(token))
    .send(body);
}

describe('businesses & services', () => {
  beforeEach(cleanDb);
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates a business (auth) → 201, owner set from token', async () => {
    const { token, user } = await registerUser();
    const res = await createBusiness(token, 'Rezerv Studio');
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Rezerv Studio');
    expect(res.body.ownerId).toBe(user.id);
    expect(res.body.openHour).toBe(9);
    expect(res.body.closeHour).toBe(17);
  });

  it('rejects business creation without auth → 401', async () => {
    const res = await request(app)
      .post('/api/businesses')
      .send({ name: 'X' });
    expect(res.status).toBe(401);
  });

  it('rejects invalid business hours → 400', async () => {
    const { token } = await registerUser();
    const res = await request(app)
      .post('/api/businesses')
      .set(authHeader(token))
      .send({ name: 'X', openHour: 18, closeHour: 9 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('lists businesses publicly', async () => {
    const { token } = await registerUser();
    await createBusiness(token, 'Public Biz');
    const res = await request(app).get('/api/businesses');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.some((b: { name: string }) => b.name === 'Public Biz')).toBe(true);
  });

  it('returns 404 for a missing business', async () => {
    const res = await request(app).get('/api/businesses/999999');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('owner adds a service → 201', async () => {
    const { token } = await registerUser();
    const biz = await createBusiness(token);
    const res = await createService(token, biz.body.id);
    expect(res.status).toBe(201);
    expect(res.body.businessId).toBe(biz.body.id);
    expect(res.body.durationMinutes).toBe(30);
  });

  it('non-owner cannot add a service → 403', async () => {
    const owner = await registerUser();
    const stranger = await registerUser();
    const biz = await createBusiness(owner.token);
    const res = await createService(stranger.token, biz.body.id);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects invalid service payload → 400', async () => {
    const { token } = await registerUser();
    const biz = await createBusiness(token);
    const res = await createService(token, biz.body.id, {
      name: 'Bad',
      durationMinutes: 0,
      priceCents: -5,
    });
    expect(res.status).toBe(400);
  });

  it('lists services publicly', async () => {
    const { token } = await registerUser();
    const biz = await createBusiness(token);
    await createService(token, biz.body.id);
    const res = await request(app).get(`/api/businesses/${biz.body.id}/services`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });
});
