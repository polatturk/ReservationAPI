import { prisma } from '../../lib/prisma.js';
import { HttpError } from '../../lib/httpError.js';
import {
  computeSlots,
  SLOT_INTERVAL_MINUTES,
  atMinutes,
} from './availability.js';

const dayMs = 24 * 60 * 60 * 1000;

async function getBusinessOrThrow(businessId: number) {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
  });
  if (!business) throw new HttpError(404, 'NOT_FOUND', 'Business not found');
  return business;
}

async function getServiceOrThrow(businessId: number, serviceId: number) {
  const service = await prisma.service.findUnique({
    where: { id: serviceId },
  });
  if (!service || service.businessId !== businessId) {
    throw new HttpError(404, 'NOT_FOUND', 'Service not found for this business');
  }
  return service;
}

/** GET /api/businesses/:id/availability — müsait slotlar. */
export async function getAvailability(
  businessId: number,
  serviceId: number,
  date: string,
): Promise<{ slots: string[] }> {
  const business = await getBusinessOrThrow(businessId);
  const service = await getServiceOrThrow(businessId, serviceId);

  const dayStart = atMinutes(date, 0);
  const dayEnd = new Date(dayStart.getTime() + dayMs - 1);

  const booked = await prisma.appointment.findMany({
    where: {
      businessId,
      status: 'BOOKED',
      startsAt: { lte: dayEnd },
      endsAt: { gte: dayStart },
    },
    select: { startsAt: true, endsAt: true },
  });

  return {
    slots: computeSlots(
      business.openHour,
      business.closeHour,
      service.durationMinutes,
      booked,
      date,
    ),
  };
}

/**
 * Slot kurallarını doğrular; ihlalinde 400 INVALID_SLOT.
 * (Çakışma kontrolü BURADA YOK — veritabanındaki EXCLUDE constraint
 * nihai hakemdir; race condition'ları uygulama katmanında çözmeye çalışmak
 * yanlış olur.)
 */
function assertValidSlot(
  startsAt: Date,
  endsAt: Date,
  openHour: number,
  closeHour: number,
): void {
  const invalid = (message: string) =>
    new HttpError(400, 'INVALID_SLOT', message);

  if (startsAt.getTime() <= Date.now()) {
    throw invalid('Cannot book a slot in the past');
  }
  if (
    startsAt.getSeconds() !== 0 ||
    startsAt.getMilliseconds() !== 0
  ) {
    throw invalid('Slot must be on a whole minute');
  }
  const startMinutes = startsAt.getHours() * 60 + startsAt.getMinutes();
  const endMinutes =
    endsAt.getHours() * 60 + endsAt.getMinutes() + (endsAt.getDate() !== startsAt.getDate() ? 24 * 60 : 0);
  if (startMinutes < openHour * 60) {
    throw invalid('Slot starts before opening hours');
  }
  if (endMinutes > closeHour * 60) {
    throw invalid('Slot ends after closing hours');
  }
  if ((startMinutes - openHour * 60) % SLOT_INTERVAL_MINUTES !== 0) {
    throw invalid('Slot must align to the 30-minute grid');
  }
}

/** POST /api/appointments — randevu oluştur. */
export async function bookAppointment(
  customerId: number,
  input: { businessId: number; serviceId: number; startsAt: Date },
) {
  const business = await getBusinessOrThrow(input.businessId);
  const service = await getServiceOrThrow(input.businessId, input.serviceId);

  const endsAt = new Date(
    input.startsAt.getTime() + service.durationMinutes * 60_000,
  );
  assertValidSlot(input.startsAt, endsAt, business.openHour, business.closeHour);

  // Çakışma varsa create, DB'deki EXCLUDE constraint'i tetikler ve hata
  // errorHandler'da 409 SLOT_TAKEN'a dönüşür.
  return prisma.appointment.create({
    data: {
      businessId: input.businessId,
      serviceId: input.serviceId,
      customerId,
      startsAt: input.startsAt,
      endsAt,
    },
  });
}

/** GET /api/appointments/me — kullanıcının kendi randevuları. */
export async function listMyAppointments(customerId: number) {
  return prisma.appointment.findMany({
    where: { customerId },
    orderBy: { startsAt: 'desc' },
  });
}

/** PATCH /api/appointments/:id/cancel — müşteri veya işletme sahibi iptal eder. */
export async function cancelAppointment(
  userId: number,
  appointmentId: number,
) {
  const appointment = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { business: { select: { ownerId: true } } },
  });
  if (!appointment) {
    throw new HttpError(404, 'NOT_FOUND', 'Appointment not found');
  }
  const isCustomer = appointment.customerId === userId;
  const isOwner = appointment.business.ownerId === userId;
  if (!isCustomer && !isOwner) {
    throw new HttpError(
      403,
      'FORBIDDEN',
      'Only the customer or the business owner can cancel this appointment',
    );
  }
  if (appointment.status !== 'BOOKED') {
    throw new HttpError(
      409,
      'INVALID_STATE',
      'Only booked appointments can be cancelled',
    );
  }
  return prisma.appointment.update({
    where: { id: appointmentId },
    data: { status: 'CANCELLED' },
  });
}

/** GET /api/businesses/:id/appointments — işletme randevuları (owner). */
export async function listBusinessAppointments(
  userId: number,
  businessId: number,
  date?: string,
) {
  const business = await getBusinessOrThrow(businessId);
  if (business.ownerId !== userId) {
    throw new HttpError(
      403,
      'FORBIDDEN',
      'Only the business owner can list appointments',
    );
  }
  const where = date
    ? {
        businessId,
        startsAt: {
          gte: atMinutes(date, 0),
          lt: new Date(atMinutes(date, 0).getTime() + dayMs),
        },
      }
    : { businessId };
  return prisma.appointment.findMany({ where, orderBy: { startsAt: 'asc' } });
}
