import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { v2 as cloudinary } from 'cloudinary';
import User from './models/User';
import Patient from './models/Patient';
import Doctor from './models/Doctor';
import Appointment from './models/Appointment';
import Review from './models/Review';
import Message from './models/Message';
import { ensureUpcomingSlots, startOfToday, slotKey } from './utils/slots';

dotenv.config();

/**
 * Demo content on top of the base seed. `npm run seed` stays the clean starting
 * state the tests use; this script layers one patient's story on it so a demo
 * video has something on every screen. It is safe to run twice: everything it
 * creates is cleared first.
 */

const PATIENT_EMAIL = process.env.DEMO_PATIENT_EMAIL || 'patient@test.com';
const DOCTOR_EMAIL = process.env.DEMO_DOCTOR_EMAIL || 'ahmed@doctor.com';
const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// A small, valid one-page PDF, built here so the demo does not depend on a file
// sitting in the repo. Helvetica can only draw Latin text, so the sheet is in
// English while everything around it stays Arabic.
const buildDemoPdf = (lines: string[]): Buffer => {
  const content = lines
    .map((line, i) => `BT /F1 12 Tf 60 ${780 - i * 22} Td (${line.replace(/[()\\]/g, '\\$&')}) Tj ET`)
    .join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
};

const uploadDemoLabFile = async (): Promise<{ url: string; name: string; type: string } | null> => {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    console.log('⚠️  لا توجد مفاتيح Cloudinary، تم تخطي ملف التحليل');
    return null;
  }
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  const pdf = buildDemoPdf([
    'Complete Blood Count (CBC)',
    'Doctor Zone Lab - Ahmed Mohamed',
    '',
    'Hemoglobin      13.8 g/dL     13.0 - 17.0',
    'WBC             7.2 x10^9/L   4.0 - 11.0',
    'Platelets       250 x10^9/L   150 - 450',
    'Hematocrit      41 %          38 - 50',
  ]);
  const uploaded = await new Promise<any>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'doctors-zone/lab-results', resource_type: 'raw', type: 'authenticated', public_id: 'demo-cbc' },
      (error, result) => (error ? reject(error) : resolve(result))
    );
    stream.end(pdf);
  });
  const url = cloudinary.url(uploaded.public_id, {
    type: 'authenticated',
    resource_type: 'raw',
    sign_url: true,
    secure: true,
  });
  return { url, name: 'صورة دم كاملة.pdf', type: 'pdf' };
};

const seedDemo = async (): Promise<void> => {
  await mongoose.connect(process.env.MONGODB_URI || '');
  console.log('📦 متصل بقاعدة البيانات');

  const patientUser = await User.findOne({ email: PATIENT_EMAIL });
  const doctorUser = await User.findOne({ email: DOCTOR_EMAIL });
  if (!patientUser || !doctorUser) {
    console.error('شغّل npm run seed الأول: المريض أو الطبيب غير موجود.');
    process.exit(1);
  }
  const patient = await Patient.findOne({ user: patientUser._id });
  const doctor = await Doctor.findOne({ user: doctorUser._id });
  if (!patient || !doctor) {
    console.error('شغّل npm run seed الأول: ملف المريض أو الطبيب غير موجود.');
    process.exit(1);
  }

  // The base seed leaves the doctor without working hours, so the appointment
  // grid has no slots to show. Open the clinic every day, 9 to 5.
  const workingHours = DAY_NAMES.map((day) => {
    const existing = (doctor.workingHours || []).find((w: any) => String(w.day).toLowerCase() === day);
    return {
      day,
      isAvailable: true,
      startTime: existing?.startTime || '09:00',
      endTime: existing?.endTime || '17:00',
      slots: existing?.slots || [],
      blockedSlots: existing?.blockedSlots || [],
    };
  });
  doctor.workingHours = workingHours as any;
  if (!doctor.slotDuration) doctor.slotDuration = 30;
  await doctor.save();
  await ensureUpcomingSlots(doctor, true);
  console.log('🗓️  تم فتح مواعيد العيادة وتوليد الفترات');

  // Clear a previous run so the script can be repeated.
  const demoAppointments = await Appointment.find({ doctor: doctor._id, patient: patient._id });
  const demoIds = demoAppointments.map((a) => a._id);
  await Review.deleteMany({ doctor: doctor._id, patient: patient._id });
  await Message.deleteMany({
    $or: [
      { sender: patientUser._id, receiver: doctorUser._id },
      { sender: doctorUser._id, receiver: patientUser._id },
    ],
  });
  await Appointment.deleteMany({ _id: { $in: demoIds } });

  // Book two of the generated slots and leave the rest open.
  const fresh: any = await Doctor.findById(doctor._id);
  const today = startOfToday();
  const freeSlots: { date: Date; startTime: string; endTime: string; day: string }[] = [];
  for (const wh of fresh.workingHours || []) {
    for (const slot of wh.slots || []) {
      const when = new Date(slot.date);
      if (when < today) continue;
      if (slot.isBooked || slot.isBlocked) continue;
      freeSlots.push({ date: when, startTime: slot.startTime, endTime: slot.endTime, day: wh.day });
    }
  }
  freeSlots.sort((a, b) => a.date.getTime() - b.date.getTime() || a.startTime.localeCompare(b.startTime));
  const firstUpcoming = freeSlots.find((s) => s.date.getTime() > today.getTime() && s.startTime === '09:00') || freeSlots.find((s) => s.date.getTime() > today.getTime());
  const secondUpcoming = freeSlots.find(
    (s) => s.date.getTime() > (firstUpcoming?.date.getTime() || 0) && s.startTime === '10:00'
  ) || freeSlots.find((s) => s.date.getTime() > (firstUpcoming?.date.getTime() || 0));
  if (!firstUpcoming || !secondUpcoming) {
    console.error('لم يتم العثور على فترات فاضية كفاية. أعد المحاولة.');
    process.exit(1);
  }

  const fee = doctor.consultationFee || 300;
  const confirmed = await Appointment.create({
    doctor: doctor._id,
    patient: patient._id,
    date: firstUpcoming.date,
    startTime: firstUpcoming.startTime,
    endTime: firstUpcoming.endTime,
    status: 'confirmed',
    reason: 'متابعة ضغط الدم ونتيجة التحليل',
    amount: fee,
    isPaid: true,
    queueNumber: 1,
  });
  const pending = await Appointment.create({
    doctor: doctor._id,
    patient: patient._id,
    date: secondUpcoming.date,
    startTime: secondUpcoming.startTime,
    endTime: secondUpcoming.endTime,
    status: 'pending',
    reason: 'كشف جديد - دوخة وصداع متكرر',
    amount: fee,
  });

  // The demo video is shot on whatever day it is shot, so the finished visits sit
  // on days of the month this script runs in (never before the 1st): the monthly
  // chart and the patient's file have history whenever the recording happens.
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const dayThisMonth = (daysBack: number): Date => {
    const when = new Date(today);
    when.setDate(when.getDate() - daysBack);
    return when < monthStart ? new Date(monthStart) : when;
  };
  const pastDate = dayThisMonth(6);
  const earlierDate = dayThisMonth(13);
  const hasEarlierVisit = earlierDate.getTime() !== pastDate.getTime();

  const completed = await Appointment.create({
    doctor: doctor._id,
    patient: patient._id,
    date: pastDate,
    startTime: '11:00',
    endTime: '11:30',
    status: 'completed',
    reason: 'ارتفاع في الضغط',
    treatment: 'تم قياس الضغط مرتين، والنتيجة 150/95. تم وصف أملوديبين 5 مجم قرص يومياً ومتابعة بعد أسبوعين مع تحليل صورة دم كاملة.',
    amount: fee,
    isPaid: true,
    queueNumber: 1,
  });
  if (hasEarlierVisit) {
    await Appointment.create({
      doctor: doctor._id,
      patient: patient._id,
      date: earlierDate,
      startTime: '10:00',
      endTime: '10:30',
      status: 'completed',
      reason: 'كشف أول - صداع مستمر',
      treatment: 'تم الفحص، والضغط 140/90. طلب تحليل صورة دم كاملة ووصف مسكن عند اللزوم مع متابعة بعد أسبوع.',
      amount: fee,
      isPaid: true,
      queueNumber: 1,
    });
  }

  // Mark the two booked slots so the grid shows them as taken.
  const markBooked = async (date: Date, startTime: string) => {
    await Doctor.updateOne(
      { _id: doctor._id },
      { $set: { 'workingHours.$[day].slots.$[slot].isBooked': true } },
      {
        arrayFilters: [
          { 'day.slots': { $elemMatch: { startTime } } },
          { 'slot.startTime': startTime, 'slot.date': { $gte: new Date(date.getFullYear(), date.getMonth(), date.getDate()), $lt: new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1) } },
        ],
      }
    );
  };
  await markBooked(firstUpcoming.date, firstUpcoming.startTime);
  await markBooked(secondUpcoming.date, secondUpcoming.startTime);
  const demoCount = hasEarlierVisit ? 4 : 3;
  console.log(`📅 تم إنشاء ${demoCount} مواعيد في هذا الشهر (${confirmed.startTime} مؤكد، ${pending.startTime} قيد الانتظار، و${hasEarlierVisit ? 'اتنين' : 'واحد'} مكتمل)`);

  const review = await Review.create({
    doctor: doctor._id,
    patient: patient._id,
    appointment: completed._id,
    rating: 5,
    comment: 'الدكتور شرح كل حاجة بالتفصيل والانتظار كان قصير. التحليل اللي طلبه ساعدني أعرف سبب الصداع، والدوا جاب نتيجة من أول أسبوع.',
    doctorResponse: 'شكراً يا أستاذ أحمد، ومتابعة الضغط كل شهر مهمة. لو رجع الصداع تاني قبل الميعاد كلمني على المنصة.',
  });
  const allReviews = await Review.find({ doctor: doctor._id });
  const average = allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;
  await Doctor.updateOne({ _id: doctor._id }, { $set: { rating: Math.round(average * 10) / 10, totalReviews: allReviews.length } });
  console.log(`⭐ تم إضافة تقييم (${review.rating} نجوم) وتحديث متوسط تقييم الطبيب`);

  const labFile = await uploadDemoLabFile();
  await Patient.updateOne(
    { _id: patient._id },
    {
      $pull: {
        labResults: { name: { $in: ['صورة دم كاملة (CBC)'] } },
        medicalHistory: { diagnosis: { $in: ['ارتفاع ضغط الدم'] } },
      },
    }
  );
  if (labFile) {
    await Patient.updateOne(
      { _id: patient._id },
      {
        $push: {
          labResults: {
            date: pastDate,
            name: 'صورة دم كاملة (CBC)',
            file: labFile,
            notes: 'النتيجة سليمة، الهيموجلوبين في المعدل الطبيعي',
            sharedWith: [doctor._id],
          },
        },
      }
    );
    console.log('🧪 تم إضافة تحليل بملف PDF مرفوع على Cloudinary');
  }
  await Patient.updateOne(
    { _id: patient._id },
    {
      $push: {
        medicalHistory: {
          date: pastDate,
          diagnosis: 'ارتفاع ضغط الدم',
          prescription: 'أملوديبين 5 مجم - قرص واحد يومياً صباحاً، مع تقليل الملح ومتابعة الضغط أسبوعياً',
          doctor: doctor._id,
          sharedWith: [doctor._id],
        },
      },
    }
  );
  console.log('📋 تم إضافة سجل طبي');

  await Message.create({
    sender: patientUser._id,
    receiver: doctorUser._id,
    appointment: confirmed._id,
    content: 'السلام عليكم دكتور، أنا أحمد محمد. التحليل طلع تمام الحمد لله، بس الضغط النهاردة 145 على 90. أكمّل على نفس الجرعة ولا أغيّر حاجة؟',
    isRead: false,
  });
  await Message.create({
    sender: doctorUser._id,
    receiver: patientUser._id,
    appointment: confirmed._id,
    content: 'وعليكم السلام يا أستاذ أحمد. كمّل على نفس الجرعة وما تقلقش، والقراءة دي مقبولة. قيس الضغط كل يوم الصبح وسجّلها، وهنشوفها مع بعض في الميعاد الجاي.',
    isRead: false,
  });
  console.log('💬 تم إضافة محادثة بين المريض والطبيب');

  console.log('\n✅ بيانات الديمو جاهزة: المريض أحمد محمد مع الطبيب د. أحمد السيد');
  await mongoose.disconnect();
  process.exit(0);
};

seedDemo().catch(async (error) => {
  console.error('❌ خطأ:', error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
