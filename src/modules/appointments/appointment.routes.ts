import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { parseId } from '../../lib/parseId.js';
import {
  createAppointmentSchema,
  availabilityQuerySchema,
  businessAppointmentsQuerySchema,
} from './appointment.validation.js';
import * as appointmentService from './appointment.service.js';

export const appointmentRouter = Router();
export const availabilityRouter = Router();
export const businessAppointmentsRouter = Router();

appointmentRouter.post(
  '/',
  requireAuth,
  validate(createAppointmentSchema),
  asyncHandler(async (req, res) => {
    const appointment = await appointmentService.bookAppointment(
      req.user!.id,
      req.body,
    );
    res.status(201).json(appointment);
  }),
);

appointmentRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await appointmentService.listMyAppointments(req.user!.id));
  }),
);

appointmentRouter.patch(
  '/:id/cancel',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(
      await appointmentService.cancelAppointment(
        req.user!.id,
        parseId(req.params.id),
      ),
    );
  }),
);

availabilityRouter.get(
  '/:id/availability',
  validate(availabilityQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { date, serviceId } = req.query as unknown as {
      date: string;
      serviceId: number;
    };
    res.json(
      await appointmentService.getAvailability(
        parseId(req.params.id),
        serviceId,
        date,
      ),
    );
  }),
);

businessAppointmentsRouter.get(
  '/:id/appointments',
  requireAuth,
  validate(businessAppointmentsQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { date } = req.query as unknown as { date?: string };
    res.json(
      await appointmentService.listBusinessAppointments(
        req.user!.id,
        parseId(req.params.id),
        date,
      ),
    );
  }),
);
