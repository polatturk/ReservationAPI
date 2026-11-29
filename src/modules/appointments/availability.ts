export interface BookedRange {
  startsAt: Date;
  endsAt: Date;
}

export const SLOT_INTERVAL_MINUTES = 30;

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

/** "YYYY-MM-DD" + günün dakikası → Date (server local time, gece taşması dahil). */
export function atMinutes(date: string, minutes: number): Date {
  const d = new Date(`${date}T00:00:00`);
  d.setMinutes(d.getMinutes() + minutes);
  return d;
}

function formatTime(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/**
 * Verilen gün için müsait slotları üretir (pure fonksiyon).
 *
 * Kurallar:
 * - openHour'dan başlayıp 30 dakikalık grid'de ilerler
 * - Slot, hizmet süresi closeHour'a sığmıyorsa elenir
 * - Slot, mevcut BOOKED randevulardan biriyle çakışıyorsa elenir
 */
export function computeSlots(
  openHour: number,
  closeHour: number,
  durationMinutes: number,
  booked: BookedRange[],
  date: string,
): string[] {
  const slots: string[] = [];
  const dayOpen = openHour * 60;
  const dayClose = closeHour * 60;

  for (
    let start = dayOpen;
    start + durationMinutes <= dayClose;
    start += SLOT_INTERVAL_MINUTES
  ) {
    const slotStart = atMinutes(date, start);
    const slotEnd = atMinutes(date, start + durationMinutes);
    const overlaps = booked.some(
      (b) => slotStart < b.endsAt && b.startsAt < slotEnd,
    );
    if (!overlaps) {
      slots.push(formatTime(start));
    }
  }
  return slots;
}
