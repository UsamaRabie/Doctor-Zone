import { IWorkingDay } from '../models/Doctor';

export const formatArabicDate = (date: Date): string => {
  return date.toLocaleDateString('ar-SA', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
};

export const generateTimeSlots = (startTime: string, endTime: string, duration: number = 30): string[] => {
  const slots: string[] = [];
  const [startH, startM] = startTime.split(':').map(Number);
  const [endH, endM] = endTime.split(':').map(Number);
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  for (let minutes = startMinutes; minutes < endMinutes; minutes += duration) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    slots.push(`${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`);
  }
  return slots;
};

export const getDayNameInArabic = (day: string): string => {
  const days: Record<string, string> = {
    sunday: 'الأحد',
    monday: 'الإثنين',
    tuesday: 'الثلاثاء',
    wednesday: 'الأربعاء',
    thursday: 'الخميس',
    friday: 'الجمعة',
    saturday: 'السبت',
  };
  return days[day.toLowerCase()] || day;
};

export const checkSlotAvailability = (
  workingHours: IWorkingDay[],
  date: Date,
  startTime: string,
  endTime: string
): boolean => {
  const dayName = date.toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();
  const workingDay = workingHours.find(
    (wd) => wd.day.toLowerCase() === dayName && wd.isAvailable
  );

  if (!workingDay) return false;

  const slot = workingDay.slots.find(
    (s) =>
      s.date.toDateString() === date.toDateString() &&
      s.startTime === startTime &&
      s.endTime === endTime &&
      !s.isBooked &&
      !s.isBlocked
  );

  return !!slot;
};
