import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { prisma } from '../../lib/prisma.js';
import { HttpError } from '../../lib/httpError.js';
import { parseId } from '../../lib/parseId.js';
import { createBusinessSchema, createServiceSchema } from './business.validation.js';

export const businessRouter = Router();
export const serviceRouter = Router();

businessRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const businesses = await prisma.business.findMany({
      include: { services: { select: { id: true, name: true } } },
      orderBy: { id: 'asc' },
    });
    res.json(businesses);
  }),
);

businessRouter.post(
  '/',
  requireAuth,
  validate(createBusinessSchema),
  asyncHandler(async (req, res) => {
    const business = await prisma.business.create({
      data: {
        name: req.body.name,
        openHour: req.body.openHour,
        closeHour: req.body.closeHour,
        ownerId: req.user!.id,
      },
    });
    res.status(201).json(business);
  }),
);

businessRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const business = await prisma.business.findUnique({
      where: { id: parseId(req.params.id) },
      include: { services: true },
    });
    if (!business) throw new HttpError(404, 'NOT_FOUND', 'Business not found');
    res.json(business);
  }),
);

serviceRouter.post(
  '/:id/services',
  requireAuth,
  validate(createServiceSchema),
  asyncHandler(async (req, res) => {
    const business = await prisma.business.findUnique({
      where: { id: parseId(req.params.id) },
    });
    if (!business) throw new HttpError(404, 'NOT_FOUND', 'Business not found');
    if (business.ownerId !== req.user!.id) {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'Only the business owner can add services',
      );
    }
    const service = await prisma.service.create({
      data: { ...req.body, businessId: business.id },
    });
    res.status(201).json(service);
  }),
);

serviceRouter.get(
  '/:id/services',
  asyncHandler(async (req, res) => {
    const business = await prisma.business.findUnique({
      where: { id: parseId(req.params.id) },
      include: { services: true },
    });
    if (!business) throw new HttpError(404, 'NOT_FOUND', 'Business not found');
    res.json(business.services);
  }),
);
