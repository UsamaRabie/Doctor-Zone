import mongoose from 'mongoose';
import Doctor from '../models/Doctor';
import Appointment from '../models/Appointment';

export const SLOT_WINDOW_DAYS = 60;

// How long a generated window is trusted before another request may regenerate
// it. This doubles as the lock that keeps two page views from writing at once.
const SYNC_TTL_MS = 6 * 60 * 60 * 1000;

const DAY_INDEX: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
};

export const dayNameOf = (date: Date): string =>
  new Date(date).toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();

// A deleted slot is remembered by this key. Rows already stored use
// `Date#toDateString()`, so the format is kept exactly as it was.
export const slotKey = (date: Date | string, startTime: string): string =>
  `${new Date(date).toDateString()}_${startTime}`;

export const localDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// A calendar day, built in the server's own timezone. `new Date('2026-12-15')`
// is UTC midnight, which lands on the 14th west of Greenwich and made bookings
// and slot lookups disagree about which day was meant. A full timestamp is
// still read as the instant it names.
export const parseDateOnly = (value: string | Date): Date => {
  if (value instanceof Date) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const raw = String(value).trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return parsed;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

export const startOfToday = (): Date => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
};

export const buildSlotTimes = (
  startTime: string,
  endTime: string,
  duration: number
): { start: string; end: string }[] => {
  const times: { start: string; end: string }[] = [];
  const [startH, startM] = String(startTime).split(':').map(Number);
  const [endH, endM] = String(endTime).split(':').map(Number);
  let current = startH * 60 + startM;
  const end = endH * 60 + endM;
  if (!Number.isFinite(current) || !Number.isFinite(end) || duration <= 0) return times;
  while (current + duration <= end) {
    const next = current + duration;
    times.push({
      start: `${String(Math.floor(current / 60)).padStart(2, '0')}:${String(current % 60).padStart(2, '0')}`,
      end: `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`,
    });
    current = next;
  }
  return times;
};

// Slots are matched by calendar day rather than by Date equality: appointments
// stored before this change carry a UTC midnight date while the slots carry a
// local midnight one.
export const findSlotFor = (doctor: any, date: Date, startTime: string) => {
  const dayName = dayNameOf(date);
  const workingDay = (doctor.workingHours || []).find(
    (wd: any) => (wd.day || '').toLowerCase() === dayName
  );
  if (!workingDay) return { workingDay: null, slot: null, dayName };
  const slot = (workingDay.slots || []).find(
    (s: any) => s.date && new Date(s.date).toDateString() === date.toDateString() && s.startTime === startTime
  );
  return { workingDay, slot: slot || null, dayName };
};

export const findWorkingDay = (doctor: any, dayName: string) =>
  (doctor.workingHours || []).find((wd: any) => (wd.day || '').toLowerCase() === String(dayName).toLowerCase());

/**
 * Fills the rolling window of bookable slots for a doctor.
 *
 * It only ever adds slots that are missing: a slot the doctor deleted for one
 * date stays deleted, a slot they added by hand for one date survives, and two
 * callers can run it at the same time without writing the same slots twice.
 */
export const ensureUpcomingSlots = async (doctor: any, force = false): Promise<void> => {
  if (!doctor || !doctor._id) return;

  const lockFilter: any = { _id: doctor._id };
  if (!force) {
    lockFilter.$or = [
      { slotsSyncedOn: { $exists: false } },
      { slotsSyncedOn: { $lt: new Date(Date.now() - SYNC_TTL_MS) } },
    ];
  }
  const lock = await Doctor.updateOne(lockFilter, { $set: { slotsSyncedOn: new Date() } });
  if (!force && lock.modifiedCount === 0) return;

  const fresh: any = await Doctor.findById(doctor._id);
  if (!fresh || !fresh.workingHours || fresh.workingHours.length === 0) return;

  const duration = fresh.slotDuration || 30;
  const today = startOfToday();
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const pushOps: { day: string; slots: any[] }[] = [];

  for (const wh of fresh.workingHours) {
    const day = String(wh.day || '').toLowerCase();
    const dayIndex = DAY_INDEX[day];
    if (!wh.isAvailable || dayIndex === undefined || !wh.startTime || !wh.endTime) continue;

    const blocked = new Set<string>(wh.blockedSlots || []);
    const existing = new Set<string>(
      (wh.slots || []).filter((s: any) => s && s.date).map((s: any) => slotKey(s.date, s.startTime))
    );

    const toAdd: any[] = [];
    for (let offset = 0; offset <= SLOT_WINDOW_DAYS; offset++) {
      const date = new Date(today);
      date.setDate(date.getDate() + offset);
      if (date.getDay() !== dayIndex) continue;

      for (const { start, end } of buildSlotTimes(wh.startTime, wh.endTime, duration)) {
        if (offset === 0) {
          const [h, m] = start.split(':').map(Number);
          if (h * 60 + m <= nowMinutes) continue; // the time has already gone
        }
        const key = slotKey(date, start);
        if (blocked.has(key) || existing.has(key)) continue;
        toAdd.push({
          _id: new mongoose.Types.ObjectId(),
          date: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
          startTime: start,
          endTime: end,
          isBooked: false,
          isBlocked: false,
        });
        existing.add(key);
      }
    }

    if (toAdd.length > 0) pushOps.push({ day: wh.day, slots: toAdd });
  }

  for (const op of pushOps) {
    await Doctor.updateOne(
      { _id: fresh._id },
      { $push: { 'workingHours.$[d].slots': { $each: op.slots } } },
      { arrayFilters: [{ 'd.day': op.day }] }
    );
  }

  // Repair the booked flags from the appointments themselves, one slot at a
  // time, so a booking taken while this ran is never overwritten.
  const future = new Date(today);
  future.setDate(future.getDate() + SLOT_WINDOW_DAYS);
  const live = await Appointment.find({
    doctor: fresh._id,
    date: { $gte: new Date(today.getTime() - 24 * 60 * 60 * 1000), $lte: future },
    status: { $nin: ['cancelled'] },
  }).select('date startTime');
  const bookedKeys = new Set<string>(live.map((a: any) => slotKey(a.date, a.startTime)));

  for (const wh of fresh.workingHours) {
    for (const slot of wh.slots || []) {
      if (!slot.date || slot.isBlocked) continue;
      const shouldBeBooked = bookedKeys.has(slotKey(slot.date, slot.startTime));
      if (slot.isBooked === shouldBeBooked) continue;
      await Doctor.updateOne(
        { _id: fresh._id },
        { $set: { 'workingHours.$[d].slots.$[s].isBooked': shouldBeBooked } },
        { arrayFilters: [{ 'd.day': wh.day }, { 's._id': slot._id }] }
      );
    }
  }
};

/** Marks one slot free again, atomically, without touching any other slot. */
export const freeSlotById = async (doctorId: any, day: string, slotId: any): Promise<boolean> => {
  if (!slotId) return false;
  const result = await Doctor.updateOne(
    { _id: doctorId, 'workingHours.slots': { $elemMatch: { _id: slotId } } },
    { $set: { 'workingHours.$[d].slots.$[s].isBooked': false } },
    { arrayFilters: [{ 'd.day': day }, { 's._id': slotId }] }
  );
  return result.modifiedCount > 0;
};

/**
 * Numbers the day's live appointments in the order the doctor will see them and
 * writes only the numbers that actually changed.
 */
export const renumberQueue = async (
  doctorId: any,
  date: Date
): Promise<{ id: string; patient: string; queueNumber: number; startTime: string }[]> => {
  const day = parseDateOnly(date);
  const from = new Date(day.getTime() - 24 * 60 * 60 * 1000);
  const to = new Date(day.getTime() + 2 * 24 * 60 * 60 * 1000);

  const nearby = await Appointment.find({
    doctor: doctorId,
    date: { $gte: from, $lte: to },
    status: { $in: ['pending', 'confirmed', 'completed'] },
  })
    .sort({ startTime: 1, createdAt: 1 })
    .select('date startTime queueNumber patient');

  const sameDay = nearby.filter((a: any) => new Date(a.date).toDateString() === day.toDateString());

  const ops: any[] = [];
  sameDay.forEach((a: any, index: number) => {
    if (a.queueNumber !== index + 1) {
      ops.push({ updateOne: { filter: { _id: a._id }, update: { $set: { queueNumber: index + 1 } } } });
    }
  });
  if (ops.length > 0) await Appointment.bulkWrite(ops);

  return sameDay.map((a: any, index: number) => ({
    id: a._id.toString(),
    patient: a.patient.toString(),
    queueNumber: index + 1,
    startTime: a.startTime,
  }));
};
