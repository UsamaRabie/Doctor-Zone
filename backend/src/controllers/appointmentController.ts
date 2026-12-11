import { Response, NextFunction } from 'express';
import Appointment from '../models/Appointment';
import Doctor from '../models/Doctor';
import Patient from '../models/Patient';
import Notification from '../models/Notification';
import User from '../models/User';
import { AuthRequest, AppointmentStatus } from '../types';
import { sendEmail } from '../config/nodemailer';
import { formatArabicDate } from '../utils/helpers';
import { emitNotification, getIO } from '../utils/socket';
import {
  appointmentConfirmationEmail,
  appointmentCancelledEmail,
} from '../utils/emailTemplates';
import { sendAppointmentBookedMessage, sendQueueUpdateMessage, sendTreatmentMessage, sendAppointmentCompletedMessage } from '../utils/telegramBot';

const APPOINTMENT_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];

export const bookAppointment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId, date, startTime, endTime, reason, familyMemberId, familyMemberName, familyMemberRelation } = req.body;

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

    const existingAppointment = await Appointment.findOne({
      doctor: doctorId,
      date: new Date(date),
      startTime,
      status: { $ne: 'cancelled' },
    });

    if (existingAppointment) {
      res.status(400).json({ message: 'هذا الموعد محجوز مسبقاً' });
      return;
    }

    const dayName = new Date(date).toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();
    const workingDay = doctor.workingHours.find((wd) => wd.day.toLowerCase() === dayName);

    if (!workingDay) {
      res.status(400).json({ message: 'الطبيب لا يعمل في هذا اليوم' });
      return;
    }

    const slot = workingDay.slots.find(
      (s) => s.startTime === startTime && s.date.toDateString() === new Date(date).toDateString()
    );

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
        date: new Date(date),
        startTime,
        // The slot owns the end time, so a client cannot book a longer visit
        // than the doctor defined.
        endTime: slot.endTime || endTime,
        reason,
        amount: doctor.consultationFee,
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

    const allToday = await Appointment.find({
      doctor: doctorId,
      date: new Date(date),
      status: { $nin: ['cancelled', 'completed'] },
    }).sort({ startTime: 1 });

    for (let i = 0; i < allToday.length; i++) {
      allToday[i].queueNumber = i + 1;
      if (!allToday[i]._id.equals(appointment._id)) await allToday[i].save();
    }

    appointment.queueNumber = allToday.findIndex((a) => a._id.equals(appointment._id)) + 1;
    await appointment.save();

    slot.isBooked = true;
    doctor.markModified('workingHours');
    await doctor.save();

    const patientUser = await (patient as any).populate('user');
    const doctorUser = await (doctor as any).populate('user');

    const formattedDate = formatArabicDate(new Date(date));

    const notif1 = await Notification.create({
      user: doctor.user._id,
      title: 'طلب موعد جديد',
      message: `لديك طلب موعد جديد من ${(patientUser as any).user.name} في ${formattedDate}`,
      type: 'appointment',
      relatedId: appointment._id.toString(),
    });
    emitNotification(doctor.user._id.toString(), notif1);

    const notif2 = await Notification.create({
      user: req.user?.id,
      title: 'تم إرسال طلب الموعد',
      message: `تم إرسال طلب حجز موعد مع د. ${(doctorUser as any).user.name} بنجاح`,
      type: 'appointment',
      relatedId: appointment._id.toString(),
    });
    emitNotification(req.user?.id!, notif2);

    const tgChatId = (patientUser as any).user?.telegramChatId;
    const doctorName = (doctorUser as any).user?.name || '';
    const patientName = (patientUser as any).user?.name || '';

    const userObj = (patientUser as any).user;
    console.log(`[TG BOOK] patientUser.user keys: ${userObj ? Object.keys(userObj).join(', ') : 'NULL'}`);
    console.log(`[TG BOOK] patientUser.user._id = ${userObj?._id}`);
    console.log(`[TG BOOK] patientUser.user.telegramChatId = ${userObj?.telegramChatId}`);
    console.log(`[TG BOOK] patientUser.user.name = ${userObj?.name}`);

    if (tgChatId) {
      sendAppointmentBookedMessage(tgChatId, appointment, doctorName, patientName);
    }

    res.status(201).json({ success: true, appointment });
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

    const appointment = await Appointment.findById(req.params.id)
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name email' } })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email phone telegramChatId' } });

    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    const doctor = await Doctor.findById(appointment.doctor);
    const patient = await Patient.findById(appointment.patient).populate('user');

    if (!doctor || !patient) {
      res.status(404).json({ message: 'بيانات غير كاملة' });
      return;
    }

    // Only the doctor on the appointment, the patient on it, or an admin may
    // change it, and each of them only within the transitions their role owns.
    const isOwnerDoctor = doctor.user.toString() === req.user?.id;
    const isOwnerPatient = patient.user.toString() === req.user?.id;
    const callerRole = req.user?.role;

    if (callerRole !== 'admin' && !isOwnerDoctor && !isOwnerPatient) {
      res.status(403).json({ message: 'ليس لديك صلاحية لتغيير هذا الموعد' });
      return;
    }

    const allowedStatuses = callerRole === 'admin'
      ? APPOINTMENT_STATUSES
      : isOwnerDoctor
        ? ['confirmed', 'completed', 'cancelled']
        : ['cancelled'];

    if (!allowedStatuses.includes(status)) {
      res.status(403).json({ message: 'ليس لديك صلاحية لهذا التغيير' });
      return;
    }

    // Repeating the same change must not repeat its side effects (emails,
    // earnings, notifications), so an appointment already in that state is a
    // no-op.
    if (appointment.status === status) {
      res.json({ success: true, appointment });
      return;
    }

    const doctorUser = await User.findById(doctor.user);
    const patientUser = patient.user as any;

    if (!doctorUser || !patientUser) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    appointment.status = status;

    if (status === 'cancelled') {
      appointment.cancelledBy = req.user?.role;
      appointment.cancellationReason = cancellationReason;

      const workingDay = doctor.workingHours.find(
        (wd) => wd.day.toLowerCase() === new Date(appointment.date).toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase()
      );

      if (workingDay) {
        const slot = workingDay.slots.find(
          (s) =>
            s.date.toDateString() === new Date(appointment.date).toDateString() &&
            s.startTime === appointment.startTime
        );
        if (slot) {
          slot.isBooked = false;
          doctor.markModified('workingHours');
          await doctor.save();
        }
      }

      const formattedDate = formatArabicDate(new Date(appointment.date));
      const timeStr = `${appointment.startTime} - ${appointment.endTime}`;

      await sendEmail(
        patientUser.email,
        'تم إلغاء الموعد - Doctors Zone',
        appointmentCancelledEmail(patientUser.name, doctorUser.name, formattedDate, timeStr)
      );

      const cancelNotif = await Notification.create({
        user: doctorUser._id,
        title: 'إلغاء موعد',
        message: `تم إلغاء موعد ${formattedDate} بواسطة ${req.user?.role === 'doctor' ? 'الطبيب' : 'المريض'}`,
        type: 'appointment',
        relatedId: appointment._id.toString(),
      });
      emitNotification(doctorUser._id.toString(), cancelNotif);
    }

    if (status === 'confirmed') {
      const formattedDate = formatArabicDate(new Date(appointment.date));
      const timeStr = `${appointment.startTime} - ${appointment.endTime}`;

      await sendEmail(
        patientUser.email,
        'تأكيد الموعد - Doctors Zone',
        appointmentConfirmationEmail(patientUser.name, doctorUser.name, formattedDate, timeStr)
      );
    }

    if (status === 'completed') {
      doctor.totalPatients = await Appointment.distinct('patient', { doctor: doctor._id }).then((p) => p.length);
      doctor.totalEarnings += appointment.amount;
      await doctor.save();

      if (patientUser.telegramChatId) {
        sendAppointmentCompletedMessage(patientUser.telegramChatId, doctorUser.name, new Date(appointment.date));
      }
    }

    if (status === 'cancelled' || status === 'completed') {
      const remaining = await Appointment.find({
        doctor: appointment.doctor,
        date: appointment.date,
        status: { $nin: ['cancelled', 'completed'] },
        _id: { $ne: appointment._id },
      }).sort({ startTime: 1 }).populate({ path: 'patient', populate: { path: 'user', select: '_id' } });

      for (let i = 0; i < remaining.length; i++) {
        remaining[i].queueNumber = i + 1;
        await remaining[i].save();
      }

      for (const apt of remaining) {
        const p = apt.patient as any;
        if (p?.user?._id) {
          getIO().to(p.user._id.toString()).emit('queueUpdated', {
            appointmentId: apt._id.toString(),
            queueNumber: apt.queueNumber,
            status: apt.status,
          });

          const aptPatientUser = await User.findById(p.user._id);
          if (aptPatientUser?.telegramChatId && apt.queueNumber) {
            sendQueueUpdateMessage(aptPatientUser.telegramChatId, apt.queueNumber, doctorUser.name, new Date(appointment.date));
          }
        }
      }
    }

    await appointment.save();

    const notificationTitle = status === 'confirmed' ? 'تم تأكيد الموعد' :
      status === 'completed' ? 'تم إكمال الموعد' : 'تم إلغاء الموعد';

    const notificationMessage = status === 'confirmed' ? `تم تأكيد موعدك مع د. ${doctorUser.name}` :
      status === 'completed' ? `تم إكمال موعدك مع د. ${doctorUser.name}` :
        `تم إلغاء موعدك مع د. ${doctorUser.name}`;

    const statusNotif = await Notification.create({
      user: patientUser._id,
      title: notificationTitle,
      message: notificationMessage,
      type: 'appointment',
      relatedId: appointment._id.toString(),
    });
    emitNotification(patientUser._id.toString(), statusNotif);

    res.json({ success: true, appointment });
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
    const appointment = await Appointment.findById(req.params.id)
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name' } });
    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    if (appointment.status === 'completed' || appointment.status === 'cancelled') {
      res.status(400).json({ message: 'لا يمكن إلغاء هذا الموعد' });
      return;
    }

    const ownerDoctor = await Doctor.findById(appointment.doctor).select('user');
    const ownerPatient = await Patient.findById(appointment.patient).select('user');
    const isOwnerDoctor = ownerDoctor?.user.toString() === req.user?.id;
    const isOwnerPatient = ownerPatient?.user.toString() === req.user?.id;

    if (req.user?.role !== 'admin' && !isOwnerDoctor && !isOwnerPatient) {
      res.status(403).json({ message: 'ليس لديك صلاحية لإلغاء هذا الموعد' });
      return;
    }

    const doctorUser = (appointment.doctor as any)?.user;
    const patientUser = await User.findById(req.user?.id);

    appointment.status = 'cancelled';
    appointment.cancelledBy = req.user?.role;
    appointment.cancellationReason = req.body.reason;
    await appointment.save();

    const doctor = await Doctor.findById(appointment.doctor);
    if (doctor) {
      const workingDay = doctor.workingHours.find(
        (wd) => wd.day.toLowerCase() === new Date(appointment.date).toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase()
      );
      if (workingDay) {
        const slot = workingDay.slots.find(
          (s) => s.date.toDateString() === new Date(appointment.date).toDateString() && s.startTime === appointment.startTime
        );
        if (slot) {
          slot.isBooked = false;
          doctor.markModified('workingHours');
          await doctor.save();
        }
      }
    }

    const remaining = await Appointment.find({
      doctor: appointment.doctor,
      date: appointment.date,
      status: { $nin: ['cancelled', 'completed'] },
      _id: { $ne: appointment._id },
    }).sort({ startTime: 1 }).populate({ path: 'patient', populate: { path: 'user', select: '_id' } });

    for (let i = 0; i < remaining.length; i++) {
      remaining[i].queueNumber = i + 1;
      await remaining[i].save();
    }

    for (const apt of remaining) {
      const p = apt.patient as any;
      if (p?.user?._id) {
        getIO().to(p.user._id.toString()).emit('queueUpdated', {
          appointmentId: apt._id.toString(),
          queueNumber: apt.queueNumber,
          status: apt.status,
        });

        const aptPatientUser = await User.findById(p.user._id);
        if (aptPatientUser?.telegramChatId && apt.queueNumber) {
          sendQueueUpdateMessage(aptPatientUser.telegramChatId, apt.queueNumber, doctorUser.name, new Date(appointment.date));
        }
      }
    }

    if (doctorUser?._id) {
      const cancelNotif = await Notification.create({
        user: doctorUser._id,
        title: 'إلغاء موعد من مريض',
        message: `ألغى المريض ${patientUser?.name || ''} موعده ${formatArabicDate(new Date(appointment.date))}`,
        type: 'appointment',
        relatedId: appointment._id.toString(),
      });
      emitNotification(doctorUser._id.toString(), cancelNotif);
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

    const appointment = await Appointment.findById(req.params.id)
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email phone telegramChatId' } });

    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    if (appointment.doctor.toString() !== doctor._id.toString()) {
      res.status(403).json({ message: 'هذا الموعد ليس لك' });
      return;
    }

    const wasCompleted = appointment.status === 'completed';

    appointment.treatment = req.body.treatment;
    if (req.body.markCompleted && !wasCompleted) {
      appointment.status = 'completed';
    }
    await appointment.save();

    const patientUser = (appointment.patient as any)?.user;
    const doctorUser = await User.findById(req.user?.id).select('name');

    const treatNotif = await Notification.create({
      user: patientUser?._id,
      title: 'وصفة طبية جديدة',
      message: `قام د. ${doctorUser?.name || ''} بإضافة وصفة طبية لموعدك`,
      type: 'appointment',
      relatedId: appointment._id.toString(),
    });
    if (patientUser?._id) emitNotification(patientUser._id.toString(), treatNotif);

    if (patientUser?.telegramChatId && doctorUser) {
      sendTreatmentMessage(patientUser.telegramChatId, doctorUser.name, new Date(appointment.date), req.body.treatment);
    }

    if (req.body.markCompleted && !wasCompleted) {
      // Same bookkeeping as completing an appointment from the schedule, and
      // only once per appointment.
      doctor.totalAppointments += 1;
      doctor.totalEarnings += appointment.amount;
      doctor.totalPatients = await Appointment.distinct('patient', { doctor: doctor._id }).then((p) => p.length);
      await doctor.save();
    }

    res.json({ success: true, appointment });
  } catch (error) {
    next(error);
  }
};

export const getQueueInfo = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId } = req.params;
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todayAppointments = await Appointment.find({
      doctor: doctorId,
      date: { $gte: today, $lt: tomorrow },
      status: { $nin: ['cancelled'] },
    }).sort({ startTime: 1 });

    const myAppointment = todayAppointments.find(
      (a) => a.patient.toString() === patient._id.toString()
    );

    const completedCount = todayAppointments.filter((a) => a.status === 'completed').length;

    // Only this patient's own position is theirs to see; the rest of the day's
    // appointments stay private.
    res.json({
      success: true,
      queue: {
        totalToday: todayAppointments.length,
        completedSoFar: completedCount,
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
