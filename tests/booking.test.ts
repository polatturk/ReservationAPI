import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  request,
  app,
  prisma,
  registerUser,
  authHeader,
  cleanDb,
} from './helpers.js';

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

/** Yarının tarihi "YYYY-MM-DD" (server local time). */
function tomorrowISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-MM-DD" + "HH:mm" → ISO string. */
function atTime(dateISO: string, time: string): string {
  return new Date(`${dateISO}T${time}:00`).toISOString();
}

interface Setup {
  ownerToken: string;
  customerToken: string;
  businessId: number;
  serviceId: number; // 30 dk, 09:00-17:00 işletmesi
  tomorrow: string;
}

async function setupBusiness(serviceOverrides: Record<string, unknown> = {}): Promise<Setup> {
  const owner = await registerUser();
  const biz = await request(app)
    .post('/api/businesses')
    .set(authHeader(owner.token))
    .send({ name: 'Rezerv Studio' });
  const service = await request(app)
    .post(`/api/businesses/${biz.body.id}/services`)
    .set(authHeader(owner.token))
    .send({
      name: 'Haircut',
      durationMinutes: 30,
      priceCents: 25000,
      ...serviceOverrides,
    });
  const customer = await registerUser();
  return {
    ownerToken: owner.token,
    customerToken: customer.token,
    businessId: biz.body.id,
    serviceId: service.body.id,
    tomorrow: tomorrowISO(),
  };
}

function book(token: string, s: Setup, time: string, serviceId = s.serviceId) {
  return request(app)
    .post('/api/appointments')
    .set(authHeader(token))
    .send({
      businessId: s.businessId,
      serviceId,
      startsAt: atTime(s.tomorrow, time),
    });
}

describe('booking', () => {
  beforeEach(cleanDb);
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('books an appointment → 201, endsAt computed from service duration', async () => {
    const s = await setupBusiness();
    const res = await book(s.customerToken, s, '10:00');
    expect(res.status).toBe(201);
    expect(res.body.businessId).toBe(s.businessId);
    expect(res.body.status).toBe('BOOKED');
    expect(new Date(res.body.endsAt).getTime()).toBe(
      new Date(res.body.startsAt).getTime() + 30 * 60_000,
    );
  });

  it('two concurrent requests for the same slot → exactly one 201, one 409 SLOT_TAKEN', async () => {
    const s = await setupBusiness();
    const other = await registerUser();
    const [a, b] = await Promise.all([
      book(s.customerToken, s, '10:00'),
      book(other.token, s, '10:00'),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 409]);
    const conflict = a.status === 409 ? a : b;
    expect(conflict.body.error.code).toBe('SLOT_TAKEN');
  });

  it('sequential double booking of the same slot → 409', async () => {
    const s = await setupBusiness();
    const first = await book(s.customerToken, s, '11:00');
    expect(first.status).toBe(201);
    const second = await book(s.customerToken, s, '11:00');
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('SLOT_TAKEN');
  });

  it('overlapping but not identical slots also conflict (10:00-10:30 vs 10:15 is off-grid; 60min 09:30 vs 10:00 30min)', async () => {
    const s = await setupBusiness({ durationMinutes: 60 }); // 09:30-10:30
    const other = await registerUser();
    const first = await book(s.customerToken, s, '09:30');
    expect(first.status).toBe(201);
    // 60dk hizmetle 09:30 çakışan başka bir 60dk slot: 10:00-11:00
    const second = await book(other.token, s, '10:00');
    expect(second.status).toBe(409);
  });

  it('availability excludes booked slots and includes free ones', async () => {
    const s = await setupBusiness();
    const res1 = await request(app).get(
      `/api/businesses/${s.businessId}/availability?date=${s.tomorrow}&serviceId=${s.serviceId}`,
    );
    expect(res1.status).toBe(200);
    expect(res1.body.slots).toContain('10:00');

    await book(s.customerToken, s, '10:00');

    const res2 = await request(app).get(
      `/api/businesses/${s.businessId}/availability?date=${s.tomorrow}&serviceId=${s.serviceId}`,
    );
    expect(res2.body.slots).not.toContain('10:00');
    expect(res2.body.slots).toContain('10:30');
  });

  it('cancelled slot becomes available and re-bookable', async () => {
    const s = await setupBusiness();
    const created = await book(s.customerToken, s, '14:00');
    expect(created.status).toBe(201);

    const cancel = await request(app)
      .patch(`/api/appointments/${created.body.id}/cancel`)
      .set(authHeader(s.customerToken));
    expect(cancel.status).toBe(200);
    expect(cancel.body.status).toBe('CANCELLED');

    const avail = await request(app).get(
      `/api/businesses/${s.businessId}/availability?date=${s.tomorrow}&serviceId=${s.serviceId}`,
    );
    expect(avail.body.slots).toContain('14:00');

    const rebook = await book(s.customerToken, s, '14:00');
    expect(rebook.status).toBe(201);
  });

  it('rejects booking in the past → 400', async () => {
    const s = await setupBusiness();
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const dateISO = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
    const res = await request(app)
      .post('/api/appointments')
      .set(authHeader(s.customerToken))
      .send({
        businessId: s.businessId,
        serviceId: s.serviceId,
        startsAt: atTime(dateISO, '10:00'),
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SLOT');
  });

  it('rejects off-grid start time (10:15) → 400', async () => {
    const s = await setupBusiness();
    const res = await book(s.customerToken, s, '10:15');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SLOT');
  });

  it('rejects booking before opening hours (08:00) → 400', async () => {
    const s = await setupBusiness();
    const res = await book(s.customerToken, s, '08:00');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SLOT');
  });

  it('rejects a slot the service duration does not fit (60min at 16:30, closes 17:00) → 400', async () => {
    const s = await setupBusiness({ durationMinutes: 60 });
    const res = await book(s.customerToken, s, '16:30');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_SLOT');
  });

  it('availability omits slots the service duration does not fit (60min service, last slot 16:00)', async () => {
    const s = await setupBusiness({ durationMinutes: 60 });
    const res = await request(app).get(
      `/api/businesses/${s.businessId}/availability?date=${s.tomorrow}&serviceId=${s.serviceId}`,
    );
    expect(res.body.slots).toContain('16:00');
    expect(res.body.slots).not.toContain('16:30');
    expect(res.body.slots).not.toContain('17:00');
  });

  it('rejects booking for a service of another business → 404', async () => {
    const s = await setupBusiness();
    const otherBiz = await setupBusiness();
    const res = await book(s.customerToken, s, '10:00', otherBiz.serviceId);
    expect(res.status).toBe(404);
  });

  it('GET /api/appointments/me lists own appointments', async () => {
    const s = await setupBusiness();
    await book(s.customerToken, s, '09:00');
    await book(s.customerToken, s, '12:00');
    const stranger = await registerUser();
    await book(stranger.token, s, '15:00');
    const res = await request(app)
      .get('/api/appointments/me')
      .set(authHeader(s.customerToken));
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });

  it('owner lists business appointments; non-owner gets 403', async () => {
    const s = await setupBusiness();
    await book(s.customerToken, s, '09:00');
    const asOwner = await request(app)
      .get(`/api/businesses/${s.businessId}/appointments`)
      .set(authHeader(s.ownerToken));
    expect(asOwner.status).toBe(200);
    expect(asOwner.body).toHaveLength(1);

    const asStranger = await request(app)
      .get(`/api/businesses/${s.businessId}/appointments`)
      .set(authHeader(s.customerToken));
    expect(asStranger.status).toBe(403);
  });

  it('owner filters business appointments by date', async () => {
    const s = await setupBusiness();
    await book(s.customerToken, s, '09:00');
    const res = await request(app)
      .get(`/api/businesses/${s.businessId}/appointments?date=${s.tomorrow}`)
      .set(authHeader(s.ownerToken));
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);

    const empty = await request(app)
      .get(`/api/businesses/${s.businessId}/appointments?date=2020-01-01`)
      .set(authHeader(s.ownerToken));
    expect(empty.body).toHaveLength(0);
  });

  it('cancel rules: stranger 403, double cancel 409, customer can cancel own', async () => {
    const s = await setupBusiness();
    const created = await book(s.customerToken, s, '13:00');
    const id = created.body.id;

    const stranger = await registerUser();
    const asStranger = await request(app)
      .patch(`/api/appointments/${id}/cancel`)
      .set(authHeader(stranger.token));
    expect(asStranger.status).toBe(403);

    const asCustomer = await request(app)
      .patch(`/api/appointments/${id}/cancel`)
      .set(authHeader(s.customerToken));
    expect(asCustomer.status).toBe(200);

    const again = await request(app)
      .patch(`/api/appointments/${id}/cancel`)
      .set(authHeader(s.customerToken));
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('INVALID_STATE');
  });

  it('business owner can cancel a customer appointment', async () => {
    const s = await setupBusiness();
    const created = await book(s.customerToken, s, '15:00');
    const res = await request(app)
      .patch(`/api/appointments/${created.body.id}/cancel`)
      .set(authHeader(s.ownerToken));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('CANCELLED');
  });

  it('booking requires authentication → 401', async () => {
    const s = await setupBusiness();
    const res = await request(app)
      .post('/api/appointments')
      .send({
        businessId: s.businessId,
        serviceId: s.serviceId,
        startsAt: atTime(s.tomorrow, '10:00'),
      });
    expect(res.status).toBe(401);
  });
});
