import { describe, it, expect, afterAll } from 'vitest';
import { request, app, prisma } from './helpers.js';

describe('API documentation', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('redirects /api/docs to the Swagger UI', async () => {
    const res = await request(app).get('/api/docs');
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('/api/docs/');
  });

  it('serves Swagger UI at /api/docs/', async () => {
    const res = await request(app).get('/api/docs/');
    expect(res.status).toBe(200);
    expect(res.type).toBe('text/html');
  });

  it('serves the raw OpenAPI spec at /api/docs.json', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.paths).toHaveProperty('/api/auth/register');
    expect(res.body.paths).toHaveProperty('/api/appointments');
    expect(res.body.components.securitySchemes).toHaveProperty('bearerAuth');
    expect(res.body.components.securitySchemes.bearerAuth.scheme).toBe('bearer');
  });
});
