import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const formatArabicDate = (date: string | Date): string => {
  return new Date(date).toLocaleDateString('ar-SA', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
};

export const formatArabicTime = (time: string): string => {
  const [hours, minutes] = time.split(':').map(Number);
  const date = new Date();
  date.setHours(hours, minutes);
  return date.toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' });
};

export const formatPrice = (price: number): string => {
  return new Intl.NumberFormat('ar-EG', {
    style: 'currency',
    currency: 'EGP',
  }).format(price);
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

export const getStatusColor = (status: string): string => {
  const colorMap: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-800',
    confirmed: 'bg-blue-100 text-blue-800',
    completed: 'bg-green-100 text-green-800',
    cancelled: 'bg-red-100 text-red-800',
  };
  return colorMap[status] || 'bg-gray-100 text-gray-800';
};

export const specialties = [
  { value: 'قلبية', label: 'أمراض القلب' },
  { value: 'جلدية', label: 'الأمراض الجلدية' },
  { value: 'عظام', label: 'جراحة العظام' },
  { value: 'أطفال', label: 'طب الأطفال' },
  { value: 'نساء وتوليد', label: 'النساء والتوليد' },
  { value: 'عيون', label: 'طب العيون' },
  { value: 'أنف وأذن وحنجرة', label: 'الأنف والأذن والحنجرة' },
  { value: 'باطنة', label: 'الأمراض الباطنية' },
  { value: 'نفسية', label: 'الطب النفسي' },
  { value: 'أسنان', label: 'طب الأسنان' },
  { value: 'مسالك بولية', label: 'المسالك البولية' },
  { value: 'مخ وأعصاب', label: 'المخ والأعصاب' },
  { value: 'تغذية', label: 'التغذية العلاجية' },
  { value: 'علاج طبيعي', label: 'العلاج الطبيعي' },
  { value: 'أورام', label: 'الأورام' },
];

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
