import express from 'express';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { openApiDocument } from './docs/openapi.js';
import { errorHandler } from './middleware/errorHandler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import {
  businessRouter,
  serviceRouter,
} from './modules/businesses/business.routes.js';
import {
  appointmentRouter,
  availabilityRouter,
  businessAppointmentsRouter,
} from './modules/appointments/appointment.routes.js';

const isTest = process.env.NODE_ENV === 'test';

function limiter(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    // Test süiti çok sayıda istek atar; test ortamında limiter devre dışı.
    skip: () => isTest,
  });
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  // Rate limiting: global 100 istek / 15 dk, auth uçları 20 istek / 15 dk.
  app.use('/api', limiter(15 * 60 * 1000, 100));
  app.use('/api/auth', limiter(15 * 60 * 1000, 20));

  // API dokümantasyonu: Swagger UI + ham OpenAPI spec
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
  app.get('/api/docs.json', (_req, res) => {
    res.json(openApiDocument);
  });

  // Rotalar
  app.use('/api/auth', authRouter);
  app.use('/api/businesses', businessRouter);
  app.use('/api/businesses', serviceRouter); // /:id/services (businessRouter içinde mount da olur; ayrı mount sıra sorununu önler)
  app.use('/api/businesses', availabilityRouter); // GET /:id/availability
  app.use('/api/businesses', businessAppointmentsRouter); // GET /:id/appointments (owner)
  app.use('/api/appointments', appointmentRouter);

  app.use(errorHandler);
  return app;
}

export const app = createApp();
