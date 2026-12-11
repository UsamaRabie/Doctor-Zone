import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const formatArabicDate = (date: string | Date): string => {
  // ar-EG is the Egyptian Arabic locale and gives Gregorian dates; ar-SA
  // defaults to the Hijri calendar.
  return new Date(date).toLocaleDateString('ar-EG', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
};

export const formatTime12h = (time: string): string => {
  const [h, m] = time.split(':').map(Number);
  const period = h >= 12 ? 'مساءً' : 'صباحاً';
  const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
};

/** File size for the upload fields: bytes, then kilobytes, then megabytes. */
export const formatFileSize = (bytes?: number): string => {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size.toLocaleString('ar-EG')} بايت`;
  if (size < 1024 * 1024) {
    return `${(size / 1024).toLocaleString('ar-EG', { maximumFractionDigits: 1 })} كيلوبايت`;
  }
  return `${(size / (1024 * 1024)).toLocaleString('ar-EG', { maximumFractionDigits: 1 })} ميجابايت`;
};

export const formatPrice = (price: number): string => {
  // The clinic bills in Egyptian pounds, so the amount is formatted in Egyptian
  // Arabic with the EGP currency, not riyals.
  return new Intl.NumberFormat('ar-EG', {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0,
  }).format(Number(price) || 0);
};

export const getInitials = (name: string): string => {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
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

export const translateStatus = (status: string): string => {
  const statusMap: Record<string, string> = {
    pending: 'قيد الانتظار',
    confirmed: 'مؤكد',
    completed: 'مكتمل',
    cancelled: 'ملغي',
  };
  return statusMap[status] || status;
};

export const translateRelation = (relation?: string): string => {
  const relationMap: Record<string, string> = {
    wife: 'زوجة', husband: 'زوج', son: 'ابن', daughter: 'ابنة',
    mother: 'أم', father: 'أب', sister: 'أخت', brother: 'أخ', other: 'آخر',
  };
  return relation ? relationMap[relation] || relation : '';
};

export const getStatusColor = (status: string): string => {
  const colorMap: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-800',
    confirmed: 'bg-blue-100 text-blue-800',
    completed: 'bg-green-100 text-green-800',
    cancelled: 'bg-red-100 text-red-800',
  };
  return colorMap[status] || 'bg-gray-100 text-gray-800';
};

// One name per specialty: the same strings the doctor profile stores and every
// screen shows. The old short forms are mapped in normalizeSpecialty.
export const specialties = [
  { value: 'قلب وأوعية دموية', label: 'أمراض القلب' },
  { value: 'جلدية وتجميل', label: 'الأمراض الجلدية' },
  { value: 'عظام ومفاصل', label: 'جراحة العظام' },
  { value: 'أطفال وحديثي ولادة', label: 'طب الأطفال' },
  { value: 'نساء وتوليد', label: 'النساء والتوليد' },
  { value: 'عيون', label: 'طب العيون' },
  { value: 'أنف وأذن وحنجرة', label: 'الأنف والأذن والحنجرة' },
  { value: 'باطنة', label: 'الأمراض الباطنية' },
  { value: 'نفسية وعصبية', label: 'الطب النفسي' },
  { value: 'أسنان', label: 'طب الأسنان' },
  { value: 'مسالك بولية', label: 'المسالك البولية' },
  { value: 'مخ وأعصاب', label: 'المخ والأعصاب' },
  { value: 'تغذية', label: 'التغذية العلاجية' },
  { value: 'علاج طبيعي', label: 'العلاج الطبيعي' },
  { value: 'أورام', label: 'الأورام' },
];

const legacySpecialties: Record<string, string> = {
  'قلبية': 'قلب وأوعية دموية',
  'جلدية': 'جلدية وتجميل',
  'عظام': 'عظام ومفاصل',
  'أطفال': 'أطفال وحديثي ولادة',
  'نفسية': 'نفسية وعصبية',
};

/** Old short specialty values saved before the naming was unified. */
export const normalizeSpecialty = (value?: string): string => {
  if (!value) return '';
  return legacySpecialties[value] || value;
};

export const bloodGroups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const weekDays = [
  { value: 'sunday', label: 'الأحد' },
  { value: 'monday', label: 'الإثنين' },
  { value: 'tuesday', label: 'الثلاثاء' },
  { value: 'wednesday', label: 'الأربعاء' },
  { value: 'thursday', label: 'الخميس' },
  { value: 'friday', label: 'الجمعة' },
  { value: 'saturday', label: 'السبت' },
];

// A calendar day as `YYYY-MM-DD`, taken from the local date. `toISOString()`
// converts to UTC first, which names the day before for anyone east of
// Greenwich and made a booking land on the wrong date.
export const toDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// Reads a `YYYY-MM-DD` key back as that same local day, not UTC midnight. A
// full timestamp keeps the day it lands on locally.
export const parseDateKey = (value: string): Date => {
  const raw = String(value).trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (dateOnly) return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  const parsed = new Date(raw);
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};
