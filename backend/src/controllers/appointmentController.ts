import { Response, NextFunction } from 'express';
import Appointment from '../models/Appointment';
import Doctor from '../models/Doctor';
import Patient from '../models/Patient';
import Notification from '../models/Notification';
import User from '../models/User';
import { AuthRequest } from '../types';
import { sendEmail } from '../config/nodemailer';
import { formatArabicDate } from '../utils/helpers';
import { emitNotification, getIO } from '../utils/socket';
import {
  appointmentConfirmationEmail,
  appointmentCancelledEmail,
} from '../utils/emailTemplates';
import { sendAppointmentBookedMessage, sendQueueUpdateMessage, sendTreatmentMessage, sendAppointmentCompletedMessage } from '../utils/telegramBot';
import {
  dayNameOf,
  ensureUpcomingSlots,
  findSlotFor,
  parseDateOnly,
  renumberQueue,
  startOfToday,
} from '../utils/slots';

const APPOINTMENT_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

// What a status is allowed to become. Repeating a change is not a transition,
// and a finished appointment stays finished.
const TRANSITIONS: Record<string, string[]> = {
  pending: ['confirmed', 'completed', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

const ROLE_LABEL: Record<string, string> = {
  patient: 'المريض',
  doctor: 'الطبيب',
  assistant: 'المساعد',
  admin: 'الإدارة',
};

interface Actor {
  id: string;
  role: string;
  isOwnerDoctor: boolean;
  isAssistant: boolean;
  isOwnerPatient: boolean;
  isAdmin: boolean;
}

const notifyUser = async (userId: any, title: string, message: string, relatedId: any) => {
  if (!userId) return;
  try {
    const notification = await Notification.create({
      user: userId,
      title,
      message,
      type: 'appointment',
      relatedId: String(relatedId),
    });
    emitNotification(String(userId), notification);
  } catch (error) {
    console.error('Notification failed:', error);
  }
};

/** The doctor and everyone working on that doctor's account. */
const notifyDoctorTeam = async (doctorUserId: any, doctorId: any, title: string, message: string, relatedId: any) => {
  await notifyUser(doctorUserId, title, message, relatedId);
  const assistants = await User.find({ role: 'assistant', doctor: doctorId, isActive: true }).select('_id');
  for (const assistant of assistants) {
    await notifyUser(assistant._id, title, message, relatedId);
  }
};

const emitQueueUpdates = async (
  doctorId: any,
  date: Date,
  doctorName: string,
  skipIds: string[] = []
): Promise<void> => {
  let rows: { id: string; patient: string; queueNumber: number }[] = [];
  try {
    rows = await renumberQueue(doctorId, date);
  } catch (error) {
    console.error('Queue renumber failed:', error);
    return;
  }

  for (const row of rows) {
    if (skipIds.includes(row.id)) continue;
    try {
      const patientUser = await User.findById(row.patient).select('_id telegramChatId');
      if (!patientUser) continue;
      try {
        getIO().to(patientUser._id.toString()).emit('queueUpdated', {
          appointmentId: row.id,
          queueNumber: row.queueNumber,
        });
      } catch { /* socket not ready */ }
      if (patientUser.telegramChatId) {
        sendQueueUpdateMessage(patientUser.telegramChatId, row.queueNumber, doctorName, date);
      }
    } catch (error) {
      console.error('Queue update failed:', error);
    }
  }
};

/**
 * The bookkeeping of a finished visit, run exactly once per appointment: the
 * caller only gets here after winning the status change.
 */
const applyCompletionEffects = async (
  doctorId: any,
  doctorUser: any,
  patientUser: any,
  appointment: any
): Promise<void> => {
  await Doctor.updateOne(
    { _id: doctorId },
    { $inc: { totalEarnings: appointment.amount || 0, totalAppointments: 1 } }
  );
  const distinctPatients = await Appointment.distinct('patient', { doctor: doctorId });
  await Doctor.updateOne({ _id: doctorId }, { $set: { totalPatients: distinctPatients.length } });

  await notifyUser(
    patientUser?._id,
    'تم إكمال الموعد',
    `تم إكمال موعدك مع د. ${doctorUser?.name || ''}`,
    appointment._id
  );

  if (patientUser?.telegramChatId) {
    sendAppointmentCompletedMessage(patientUser.telegramChatId, doctorUser?.name || '', new Date(appointment.date));
  }
};

export const bookAppointment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId, date, startTime, endTime, reason, familyMemberId, familyMemberName, familyMemberRelation } = req.body;

    if (!doctorId || !date || !TIME_RE.test(String(startTime))) {
      res.status(400).json({ message: 'بيانات الحجز غير مكتملة' });
      return;
    }

    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'ملف المريض غير موجود' });
      return;
    }

    const doctor = await Doctor.findById(doctorId).populate('user', 'name email');
    if (!doctor || !doctor.isApproved) {
      res.status(404).json({ message: 'الطبيب غير موجود أو غير معتمد' });
      return;
    }

    const appointmentDate = parseDateOnly(date);
    if (Number.isNaN(appointmentDate.getTime())) {
      res.status(400).json({ message: 'التاريخ غير صحيح' });
      return;
    }

    const today = startOfToday();
    if (appointmentDate.getTime() < today.getTime()) {
      res.status(400).json({ message: 'لا يمكن حجز موعد في تاريخ مضى' });
      return;
    }
    if (appointmentDate.getTime() === today.getTime()) {
      const now = new Date();
      const [h, m] = String(startTime).split(':').map(Number);
      if (h * 60 + m <= now.getHours() * 60 + now.getMinutes()) {
        res.status(400).json({ message: 'هذا الموعد انتهى وقته' });
        return;
      }
    }

    // Make sure the doctor's window covers this date before looking for a slot.
    await ensureUpcomingSlots(doctor);

    const freshDoctor: any = await Doctor.findById(doctorId).populate('user', 'name email');
    if (!freshDoctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const { workingDay, slot } = findSlotFor(freshDoctor, appointmentDate, String(startTime));

    if (!workingDay || !workingDay.isAvailable) {
      res.status(400).json({ message: 'الطبيب لا يعمل في هذا اليوم' });
      return;
    }
    if (!slot) {
      res.status(400).json({ message: 'هذا الموعد غير متاح، ربما تم حذفه من قبل الطبيب' });
      return;
    }
    if (slot.isBlocked) {
      res.status(400).json({ message: 'هذا الموعد غير متاح' });
      return;
    }
    if (slot.isBooked) {
      res.status(400).json({ message: 'هذا الموعد محجوز مسبقاً' });
      return;
    }

    let appointment;
    try {
      appointment = await Appointment.create({
        doctor: doctorId,
        patient: patient._id,
        familyMemberId,
        familyMemberName,
        familyMemberRelation,
        date: appointmentDate,
        startTime,
        // The slot owns the end time, so a client cannot book a longer visit
        // than the doctor defined.
        endTime: slot.endTime || endTime,
        reason,
        amount: freshDoctor.consultationFee,
        status: 'pending',
        queueNumber: 0,
      });
    } catch (error: any) {
      // The unique index on (doctor, date, startTime) is what actually stops two
      // patients taking the same slot in the same moment; the check above is
      // only the friendly path.
      if (error?.code === 11000) {
        res.status(400).json({ message: 'هذا الموعد محجوز مسبقاً' });
        return;
      }
      throw error;
    }

    // Claim the slot. The filter only matches while the slot is still free, so
    // a delete or another booking that landed first wins and this one backs out.
    const claim = await Doctor.updateOne(
      {
        _id: doctorId,
        workingHours: { $elemMatch: { day: workingDay.day, slots: { $elemMatch: { _id: slot._id, isBooked: false, isBlocked: false } } } },
      },
      { $set: { 'workingHours.$[d].slots.$[s].isBooked': true } },
      { arrayFilters: [{ 'd.day': workingDay.day }, { 's._id': slot._id }] }
    );

    if (claim.modifiedCount === 0) {
      await Appointment.deleteOne({ _id: appointment._id });
      res.status(400).json({ message: 'هذا الموعد لم يعد متاحاً، اختر موعداً آخر' });
      return;
    }

    const queue = await renumberQueue(doctorId, appointmentDate);
    const mine = queue.find((row) => row.id === appointment._id.toString());
    if (mine) appointment.queueNumber = mine.queueNumber;
    await Appointment.updateOne({ _id: appointment._id }, { $set: { queueNumber: appointment.queueNumber } });

    const patientUser: any = await Patient.findById(patient._id).populate('user');
    const doctorUser: any = freshDoctor.user;
    const formattedDate = formatArabicDate(appointmentDate);

    await notifyDoctorTeam(
      doctorUser?._id,
      doctorId,
      'طلب موعد جديد',
      `لديك طلب موعد جديد من ${(patientUser as any)?.user?.name || 'مريض'} في ${formattedDate}`,
      appointment._id
    );

    await notifyUser(
      req.user?.id,
      'تم إرسال طلب الموعد',
      `تم إرسال طلب حجز موعد مع د. ${doctorUser?.name || ''} بنجاح`,
      appointment._id
    );

    const tgChatId = (patientUser as any)?.user?.telegramChatId;
    if (tgChatId) {
      sendAppointmentBookedMessage(tgChatId, appointment, doctorUser?.name || '', (patientUser as any)?.user?.name || '');
    }

    res.status(201).json({ success: true, appointment });
  } catch (error) {
    next(error);
  }
};

/**
 * Moves an appointment to another one of the same doctor's free slots.
 */
export const rescheduleAppointment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { date, startTime } = req.body;

    if (!date || !TIME_RE.test(String(startTime))) {
      res.status(400).json({ message: 'يرجى اختيار التاريخ والوقت الجديد' });
      return;
    }

    const appointment: any = await Appointment.findById(req.params.id);
    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    if (appointment.status !== 'pending' && appointment.status !== 'confirmed') {
      res.status(400).json({ message: 'لا يمكن تعديل موعد منتهٍ أو ملغى' });
      return;
    }

    const doctor: any = await Doctor.findById(appointment.doctor).populate('user', 'name email');
    const patient: any = await Patient.findById(appointment.patient).populate('user', 'name email telegramChatId');
    if (!doctor || !patient) {
      res.status(404).json({ message: 'بيانات غير كاملة' });
      return;
    }

    const isOwnerDoctor = doctor.user?._id?.toString() === req.user?.id || doctor.user?.toString() === req.user?.id;
    const isOwnerPatient = patient.user?._id?.toString() === req.user?.id || patient.user?.toString() === req.user?.id;
    const isAssistant = req.user?.role === 'assistant' && req.user?.doctorId === doctor._id.toString();
    const isAdmin = req.user?.role === 'admin';

    if (!isOwnerDoctor && !isOwnerPatient && !isAssistant && !isAdmin) {
      res.status(403).json({ message: 'ليس لديك صلاحية لتعديل هذا الموعد' });
      return;
    }

    const targetDate = parseDateOnly(date);
    if (Number.isNaN(targetDate.getTime()) || targetDate.getTime() < startOfToday().getTime()) {
      res.status(400).json({ message: 'التاريخ غير صحيح' });
      return;
    }

    if (new Date(appointment.date).toDateString() === targetDate.toDateString() && appointment.startTime === startTime) {
      res.json({ success: true, appointment });
      return;
    }

    await ensureUpcomingSlots(doctor);
    const freshDoctor: any = await Doctor.findById(doctor._id);
    const { workingDay, slot } = findSlotFor(freshDoctor, targetDate, String(startTime));

    if (!workingDay || !workingDay.isAvailable || !slot || slot.isBlocked) {
      res.status(400).json({ message: 'هذا الموعد غير متاح' });
      return;
    }
    if (slot.isBooked) {
      res.status(400).json({ message: 'هذا الموعد محجوز مسبقاً' });
      return;
    }

    const claim = await Doctor.updateOne(
      {
        _id: doctor._id,
        workingHours: { $elemMatch: { day: workingDay.day, slots: { $elemMatch: { _id: slot._id, isBooked: false, isBlocked: false } } } },
      },
      { $set: { 'workingHours.$[d].slots.$[s].isBooked': true } },
      { arrayFilters: [{ 'd.day': workingDay.day }, { 's._id': slot._id }] }
    );
    if (claim.modifiedCount === 0) {
      res.status(409).json({ message: 'هذا الموعد لم يعد متاحاً، اختر موعداً آخر' });
      return;
    }

    const previousDate = new Date(appointment.date);
    const previousStart = appointment.startTime;

    let moved: any = null;
    try {
      // Only moves if nobody changed the appointment in the meantime.
      moved = await Appointment.findOneAndUpdate(
        { _id: appointment._id, date: appointment.date, startTime: previousStart, status: appointment.status },
        { $set: { date: targetDate, startTime, endTime: slot.endTime || appointment.endTime, queueNumber: 0 } },
        { new: true }
      );
    } catch (error: any) {
      if (error?.code === 11000) {
        await Doctor.updateOne(
          { _id: doctor._id },
          { $set: { 'workingHours.$[d].slots.$[s].isBooked': false } },
          { arrayFilters: [{ 'd.day': workingDay.day }, { 's._id': slot._id }] }
        );
        res.status(400).json({ message: 'هذا الموعد محجوز مسبقاً' });
        return;
      }
      throw error;
    }

    if (!moved) {
      await Doctor.updateOne(
        { _id: doctor._id },
        { $set: { 'workingHours.$[d].slots.$[s].isBooked': false } },
        { arrayFilters: [{ 'd.day': workingDay.day }, { 's._id': slot._id }] }
      );
      res.status(409).json({ message: 'تم تحديث هذا الموعد من قبل شخص آخر. حدّث الصفحة' });
      return;
    }

    // Give the old time back.
    const previousSlot = findSlotFor(freshDoctor, previousDate, previousStart).slot;
    if (previousSlot) {
      await Doctor.updateOne(
        { _id: doctor._id },
        { $set: { 'workingHours.$[d].slots.$[s].isBooked': false } },
        { arrayFilters: [{ 'd.day': dayNameOf(previousDate) }, { 's._id': previousSlot._id }] }
      );
    }

    const doctorName = (doctor.user as any)?.name || '';
    await emitQueueUpdates(doctor._id, previousDate, doctorName);
    const queue = await renumberQueue(doctor._id, targetDate);
    const mine = queue.find((row) => row.id === moved._id.toString());
    if (mine) await Appointment.updateOne({ _id: moved._id }, { $set: { queueNumber: mine.queueNumber } });

    const formattedDate = formatArabicDate(targetDate);
    const timeStr = `${startTime} - ${moved.endTime}`;

    if (isOwnerPatient) {
      await notifyDoctorTeam(
        (doctor.user as any)?._id,
        doctor._id,
        'تعديل موعد',
        `عدّل المريض ${(patient.user as any)?.name || ''} موعده إلى ${formattedDate} ${timeStr}`,
        moved._id
      );
    } else {
      await notifyUser(
        (patient.user as any)?._id,
        'تم تعديل موعدك',
        `تم نقل موعدك مع د. ${doctorName} إلى ${formattedDate} ${timeStr}`,
        moved._id
      );
      await sendEmail(
        (patient.user as any)?.email,
        'تعديل الموعد - Doctors Zone',
        appointmentConfirmationEmail((patient.user as any)?.name || '', doctorName, formattedDate, timeStr)
      );
    }

    res.json({ success: true, appointment: moved });
  } catch (error) {
    next(error);
  }
};

export const updateAppointmentStatus = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { status, cancellationReason } = req.body;

    if (!APPOINTMENT_STATUSES.includes(status)) {
      res.status(400).json({ message: 'حالة الموعد غير صحيحة' });
      return;
    }

    const appointment: any = await Appointment.findById(req.params.id);
    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    const doctor: any = await Doctor.findById(appointment.doctor).populate('user', 'name email');
    const patient: any = await Patient.findById(appointment.patient).populate('user', 'name email phone telegramChatId');

    if (!doctor || !patient) {
      res.status(404).json({ message: 'بيانات غير كاملة' });
      return;
    }

    const doctorUserId = (doctor.user as any)?._id?.toString() || doctor.user?.toString();
    const patientUserId = (patient.user as any)?._id?.toString() || patient.user?.toString();

    // The doctor on the appointment, an assistant of that doctor, the patient
    // on it, or an admin may change it, each within the transitions their role
    // owns.
    const actor: Actor = {
      id: req.user?.id || '',
      role: String(req.user?.role),
      isOwnerDoctor: doctorUserId === req.user?.id,
      isAssistant: req.user?.role === 'assistant' && req.user?.doctorId === doctor._id.toString(),
      isOwnerPatient: patientUserId === req.user?.id,
      isAdmin: req.user?.role === 'admin',
    };

    if (!actor.isAdmin && !actor.isOwnerDoctor && !actor.isAssistant && !actor.isOwnerPatient) {
      res.status(403).json({ message: 'ليس لديك صلاحية لتغيير هذا الموعد' });
      return;
    }

    const staff = actor.isAdmin || actor.isOwnerDoctor || actor.isAssistant;
    const allowedStatuses = staff ? ['confirmed', 'completed', 'cancelled'] : ['cancelled'];
    if (!allowedStatuses.includes(status)) {
      res.status(403).json({ message: 'ليس لديك صلاحية لهذا التغيير' });
      return;
    }

    // Repeating the same change must not repeat its side effects.
    if (appointment.status === status) {
      res.json({ success: true, appointment });
      return;
    }

    const allowedNext = TRANSITIONS[appointment.status] || [];
    if (!allowedNext.includes(status)) {
      res.status(400).json({ message: 'لا يمكن تغيير حالة هذا الموعد بهذا الشكل' });
      return;
    }

    // One winner only: the update only lands while the appointment is still in
    // the state this request read, so two people acting at once cannot both
    // complete it and count the earnings twice.
    const patch: any = { status };
    if (status === 'cancelled') {
      patch.cancelledBy = actor.role;
      patch.cancellationReason = cancellationReason;
    }
    const updated = await Appointment.findOneAndUpdate(
      { _id: appointment._id, status: appointment.status },
      { $set: patch },
      { new: true }
    );
    if (!updated) {
      res.status(409).json({ message: 'تم تحديث هذا الموعد من قبل شخص آخر. حدّث الصفحة' });
      return;
    }

    const doctorUser: any = doctor.user;
    const patientUser: any = patient.user;
    const formattedDate = formatArabicDate(new Date(updated.date));
    const timeStr = `${updated.startTime} - ${updated.endTime}`;
    const doctorName = doctorUser?.name || '';

    if (status === 'cancelled') {
      // Give the time back to the schedule.
      const { slot } = findSlotFor(doctor, new Date(updated.date), updated.startTime);
      if (slot && slot.isBooked) {
        await Doctor.updateOne(
          { _id: doctor._id },
          { $set: { 'workingHours.$[d].slots.$[s].isBooked': false } },
          { arrayFilters: [{ 'd.day': dayNameOf(new Date(updated.date)) }, { 's._id': slot._id }] }
        );
      }

      await emitQueueUpdates(doctor._id, new Date(updated.date), doctorName);

      if (actor.isOwnerPatient) {
        await notifyDoctorTeam(
          doctorUser?._id,
          doctor._id,
          'إلغاء موعد',
          `ألغى المريض ${patientUser?.name || ''} موعده في ${formattedDate}`,
          updated._id
        );
      } else {
        await notifyUser(
          patientUser?._id,
          'تم إلغاء الموعد',
          `تم إلغاء موعدك مع د. ${doctorName} في ${formattedDate}`,
          updated._id
        );
        await sendEmail(
          patientUser?.email,
          'تم إلغاء الموعد - Doctors Zone',
          appointmentCancelledEmail(patientUser?.name || '', doctorName, formattedDate, timeStr)
        );
      }
    }

    if (status === 'confirmed') {
      await notifyUser(
        patientUser?._id,
        'تم تأكيد الموعد',
        `تم تأكيد موعدك مع د. ${doctorName} في ${formattedDate}`,
        updated._id
      );
      await sendEmail(
        patientUser?.email,
        'تأكيد الموعد - Doctors Zone',
        appointmentConfirmationEmail(patientUser?.name || '', doctorName, formattedDate, timeStr)
      );
    }

    if (status === 'completed') {
      await applyCompletionEffects(doctor._id, doctorUser, patientUser, updated);
      await emitQueueUpdates(doctor._id, new Date(updated.date), doctorName);
    }

    res.json({ success: true, appointment: updated });
  } catch (error) {
    next(error);
  }
};

export const getPatientAppointments = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const { status, page = '1', limit = '20' } = req.query;
    const query: any = { patient: patient._id };

    if (status) query.status = status;

    const pageNum = Math.max(Number(page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(limit) || 20, 1), 100);

    const appointments = await Appointment.find(query)
      .populate({
        path: 'doctor',
        populate: { path: 'user', select: 'name email avatar' },
      })
      .sort({ date: -1, startTime: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const total = await Appointment.countDocuments(query);

    res.json({
      success: true,
      appointments,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const cancelAppointment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const appointment: any = await Appointment.findById(req.params.id);
    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    if (appointment.status === 'completed' || appointment.status === 'cancelled') {
      res.status(400).json({ message: 'لا يمكن إلغاء هذا الموعد' });
      return;
    }

    const doctor: any = await Doctor.findById(appointment.doctor).populate('user', 'name');
    const patient: any = await Patient.findById(appointment.patient).populate('user', 'name email telegramChatId');
    if (!doctor || !patient) {
      res.status(404).json({ message: 'بيانات غير كاملة' });
      return;
    }

    const doctorUserId = (doctor.user as any)?._id?.toString() || doctor.user?.toString();
    const patientUserId = (patient.user as any)?._id?.toString() || patient.user?.toString();

    const isOwnerDoctor = doctorUserId === req.user?.id;
    const isOwnerPatient = patientUserId === req.user?.id;
    const isAssistant = req.user?.role === 'assistant' && req.user?.doctorId === doctor._id.toString();

    if (req.user?.role !== 'admin' && !isOwnerDoctor && !isOwnerPatient && !isAssistant) {
      res.status(403).json({ message: 'ليس لديك صلاحية لإلغاء هذا الموعد' });
      return;
    }

    const updated = await Appointment.findOneAndUpdate(
      { _id: appointment._id, status: appointment.status },
      {
        $set: {
          status: 'cancelled',
          cancelledBy: String(req.user?.role),
          cancellationReason: req.body.reason,
        },
      },
      { new: true }
    );
    if (!updated) {
      res.status(409).json({ message: 'تم تحديث هذا الموعد من قبل شخص آخر. حدّث الصفحة' });
      return;
    }

    const { slot } = findSlotFor(doctor, new Date(updated.date), updated.startTime);
    if (slot && slot.isBooked) {
      await Doctor.updateOne(
        { _id: doctor._id },
        { $set: { 'workingHours.$[d].slots.$[s].isBooked': false } },
        { arrayFilters: [{ 'd.day': dayNameOf(new Date(updated.date)) }, { 's._id': slot._id }] }
      );
    }

    const doctorName = (doctor.user as any)?.name || '';
    const patientUser: any = patient.user;
    const formattedDate = formatArabicDate(new Date(updated.date));

    await emitQueueUpdates(doctor._id, new Date(updated.date), doctorName);

    if (isOwnerPatient) {
      await notifyDoctorTeam(
        (doctor.user as any)?._id,
        doctor._id,
        'إلغاء موعد من مريض',
        `ألغى المريض ${patientUser?.name || ''} موعده ${formattedDate}`,
        updated._id
      );
    } else {
      await notifyUser(
        patientUser?._id,
        'تم إلغاء الموعد',
        `تم إلغاء موعدك مع د. ${doctorName} في ${formattedDate}`,
        updated._id
      );
      await sendEmail(
        patientUser?.email,
        'تم إلغاء الموعد - Doctors Zone',
        appointmentCancelledEmail(
          patientUser?.name || '',
          doctorName,
          formattedDate,
          `${updated.startTime} - ${updated.endTime}`
        )
      );
    }

    res.json({ success: true, message: 'تم إلغاء الموعد بنجاح' });
  } catch (error) {
    next(error);
  }
};

export const addTreatment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(403).json({ message: 'غير مصرح' });
      return;
    }

    const appointment: any = await Appointment.findById(req.params.id)
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email phone telegramChatId' } });

    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    if (appointment.doctor.toString() !== doctor._id.toString()) {
      res.status(403).json({ message: 'هذا الموعد ليس لك' });
      return;
    }

    appointment.treatment = req.body.treatment;
    await appointment.save();

    const patientUser: any = (appointment.patient as any)?.user;
    const doctorUser = await User.findById(req.user?.id).select('name');

    await notifyUser(
      patientUser?._id,
      'وصفة طبية جديدة',
      `قام د. ${doctorUser?.name || ''} بإضافة وصفة طبية لموعدك`,
      appointment._id
    );

    if (patientUser?.telegramChatId && doctorUser) {
      sendTreatmentMessage(patientUser.telegramChatId, doctorUser.name, new Date(appointment.date), req.body.treatment);
    }

    if (req.body.markCompleted && appointment.status !== 'completed') {
      // Same bookkeeping as completing from the schedule, and only once: the
      // update only lands if the appointment is still not completed.
      const completed = await Appointment.findOneAndUpdate(
        { _id: appointment._id, status: { $ne: 'completed' } },
        { $set: { status: 'completed' } },
        { new: true }
      );
      if (completed) {
        await applyCompletionEffects(doctor._id, doctorUser, patientUser, completed);
      }
    }

    const final = await Appointment.findById(appointment._id);
    res.json({ success: true, appointment: final });
  } catch (error) {
    next(error);
  }
};

export const getQueueInfo = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId } = req.params;
    const today = startOfToday();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const isStaff = req.user?.role === 'doctor' || req.user?.role === 'assistant';
    const doctor = isStaff
      ? (req.user?.role === 'doctor'
          ? await Doctor.findOne({ user: req.user?.id }).populate('user', 'name')
          : await Doctor.findById(req.user?.doctorId).populate('user', 'name'))
      : null;

    if (isStaff && (!doctor || doctor._id.toString() !== String(doctorId))) {
      res.status(403).json({ message: 'هذا الجدول ليس لك' });
      return;
    }

    const scopedDoctorId = isStaff && doctor ? doctor._id : doctorId;

    const todayAppointments = await Appointment.find({
      doctor: scopedDoctorId,
      date: { $gte: today, $lt: tomorrow },
      status: { $nin: ['cancelled'] },
    })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name avatar' } })
      .sort({ startTime: 1, createdAt: 1 });

    if (isStaff) {
      // The desk needs the whole queue for the day, in the order it will run.
      res.json({
        success: true,
        queue: {
          totalToday: todayAppointments.length,
          completedSoFar: todayAppointments.filter((a) => a.status === 'completed').length,
          doctorName: (doctor?.user as any)?.name || '',
          list: todayAppointments.map((a, index) => ({
            appointmentId: a._id,
            position: index + 1,
            startTime: a.startTime,
            endTime: a.endTime,
            status: a.status,
            patientName: (a.patient as any)?.user?.name || 'مريض',
            patientAvatar: (a.patient as any)?.user?.avatar,
            familyMemberName: a.familyMemberName,
            reason: a.reason,
          })),
        },
      });
      return;
    }

    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const myAppointment = todayAppointments.find(
      (a) => a.patient.toString() === patient._id.toString()
    );

    // Only this patient's own position is theirs to see; the rest of the day's
    // appointments stay private.
    res.json({
      success: true,
      queue: {
        totalToday: todayAppointments.length,
        completedSoFar: todayAppointments.filter((a) => a.status === 'completed').length,
        myPosition: myAppointment ? todayAppointments.indexOf(myAppointment) + 1 : null,
        myQueueNumber: myAppointment ? todayAppointments.indexOf(myAppointment) + 1 : null,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getPendingReviews = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const completedAppointments = await Appointment.find({
      patient: patient._id,
      status: 'completed',
    }).populate({
      path: 'doctor',
      populate: { path: 'user', select: 'name avatar' },
    });

    const Review = require('../models/Review').default;
    const reviews = await Review.find({ patient: patient._id });

    const unreviewed = completedAppointments.filter((a) => {
      if (a.familyMemberName) {
        return !reviews.some((r: any) =>
          r.doctor.toString() === a.doctor._id.toString() &&
          r.familyMemberName === a.familyMemberName
        );
      }
      return !reviews.some((r: any) =>
        r.doctor.toString() === a.doctor._id.toString() &&
        !r.familyMemberName
      );
    });

    res.json({
      success: true,
      pendingReviews: unreviewed.slice(0, 5),
    });
  } catch (error) {
    next(error);
  }
};
