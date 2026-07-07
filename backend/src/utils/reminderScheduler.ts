import Appointment from '../models/Appointment';
import Notification from '../models/Notification';
import { formatArabicDate } from './helpers';
import { sendWhatsAppMessage } from './whatsapp';

export async function checkAndSendReminders(): Promise<void> {
  try {
    const now = new Date();
    const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    in24h.setHours(23, 59, 59, 999);

    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const upcoming = await Appointment.find({
      status: { $in: ['pending', 'confirmed'] },
      date: { $gte: startOfToday, $lte: in24h },
    })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email phone' } })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } });

    for (const apt of upcoming) {
      const aptDateTime = new Date(apt.date);
      const [h, m] = apt.startTime.split(':').map(Number);
      aptDateTime.setHours(h, m, 0, 0);

      const diffMs = aptDateTime.getTime() - now.getTime();
      const diffHours = diffMs / (1000 * 60 * 60);
      const formattedDate = formatArabicDate(apt.date);
      const patientUser = (apt.patient as any)?.user;
      const doctorUser = (apt.doctor as any)?.user;

      if (!patientUser) continue;

      const doctorName = doctorUser?.name || 'الطبيب';
      const patientPhone = patientUser.phone || '';

      let shouldSave = false;

      // 24-hour reminder
      if (diffHours > 23 && diffHours < 25 && !apt.reminded24h) {
        const msg = `Doctors Zone:\nتذكير بموعدك مع د. ${doctorName}\n📅 ${formattedDate}\n⏰ ${apt.startTime}\n\nيرجى الالتزام بالموعد.`;
        if (patientPhone) await sendWhatsAppMessage(patientPhone, msg);
        await Notification.create({
          user: patientUser._id,
          title: 'تذكير بموعدك',
          message: `تذكير: موعدك مع د. ${doctorName} يوم ${formattedDate} الساعة ${apt.startTime}`,
          type: 'reminder',
          relatedId: apt._id.toString(),
        });
        apt.reminded24h = true;
        shouldSave = true;
      }

      // 2-hour reminder
      if (diffHours > 1.8 && diffHours < 2.2 && !apt.reminded2h) {
        const msg = `Doctors Zone:\nموعدك مع د. ${doctorName} بعد ساعتين\n⏰ ${apt.startTime}\n📍 رقم دورك: ${apt.queueNumber || '--'}\n\nنتمنى لك زيارة موفقة.`;
        if (patientPhone) await sendWhatsAppMessage(patientPhone, msg);
        await Notification.create({
          user: patientUser._id,
          title: 'تذكير باقتراب الموعد',
          message: `موعدك مع د. ${doctorName} بعد ساعتين (${apt.startTime}). رقم دورك: ${apt.queueNumber || '--'}`,
          type: 'reminder',
          relatedId: apt._id.toString(),
        });
        apt.reminded2h = true;
        shouldSave = true;
      }

      // 1-hour reminder
      if (diffHours > 0.8 && diffHours < 1.2 && !apt.reminded1h) {
        const msg = `Doctors Zone:\nموعدك مع د. ${doctorName} بعد ساعة!\n⏰ ${apt.startTime}\n🎯 رقم دورك في الكشف: ${apt.queueNumber || '--'}\n\nيرجى التواجد في الموعد.`;
        if (patientPhone) await sendWhatsAppMessage(patientPhone, msg);
        await Notification.create({
          user: patientUser._id,
          title: 'تذكير باقتراب الموعد',
          message: `موعدك مع د. ${doctorName} بعد ساعة (${apt.startTime}). رقم دورك: ${apt.queueNumber || '--'}`,
          type: 'reminder',
          relatedId: apt._id.toString(),
        });
        apt.reminded1h = true;
        shouldSave = true;
      }

      if (shouldSave) {
        await apt.save();
      }
    }
  } catch (error) {
    console.error('[ReminderScheduler] Error:', error);
  }
}

let intervalId: NodeJS.Timeout | null = null;

export function startReminderScheduler(): void {
  console.log('[ReminderScheduler] Started (checking every 60s)');
  checkAndSendReminders();
  intervalId = setInterval(checkAndSendReminders, 60 * 1000);
}

export function stopReminderScheduler(): void {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
