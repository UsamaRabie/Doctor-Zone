import { Response, NextFunction } from 'express';
import Appointment from '../models/Appointment';
import Doctor from '../models/Doctor';
import Patient from '../models/Patient';
import Notification from '../models/Notification';
import User from '../models/User';
import { AuthRequest, AppointmentStatus } from '../types';
import { sendEmail } from '../config/nodemailer';
import { formatArabicDate } from '../utils/helpers';
import {
  appointmentConfirmationEmail,
  appointmentCancelledEmail,
} from '../utils/emailTemplates';

export const bookAppointment = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { doctorId, date, startTime, endTime, reason } = req.body;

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

    const appointment = await Appointment.create({
      doctor: doctorId,
      patient: patient._id,
      date: new Date(date),
      startTime,
      endTime,
      reason,
      amount: doctor.consultationFee,
      status: 'pending',
    });

    const workingDay = doctor.workingHours.find(
      (wd) => wd.day.toLowerCase() === new Date(date).toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase()
    );

    if (workingDay) {
      const slot = workingDay.slots.find(
        (s) =>
          s.date.toDateString() === new Date(date).toDateString() &&
          s.startTime === startTime
      );
      if (slot) {
        slot.isBooked = true;
        await doctor.save();
      }
    }

    const patientUser = await (patient as any).populate('user');
    const doctorUser = await (doctor as any).populate('user');

    const formattedDate = formatArabicDate(new Date(date));

    await Notification.create({
      user: doctor.user._id,
      title: 'طلب موعد جديد',
      message: `لديك طلب موعد جديد من ${(patientUser as any).user.name} في ${formattedDate}`,
      type: 'appointment',
      relatedId: appointment._id.toString(),
    });

    await Notification.create({
      user: req.user?.id,
      title: 'تم إرسال طلب الموعد',
      message: `تم إرسال طلب حجز موعد مع د. ${(doctorUser as any).user.name} بنجاح`,
      type: 'appointment',
      relatedId: appointment._id.toString(),
    });

    res.status(201).json({ success: true, appointment });
  } catch (error) {
    next(error);
  }
};

export const updateAppointmentStatus = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { status, cancellationReason } = req.body;

    const appointment = await Appointment.findById(req.params.id)
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name email' } })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name email' } });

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
    }

    await appointment.save();

    const notificationTitle = status === 'confirmed' ? 'تم تأكيد الموعد' :
      status === 'completed' ? 'تم إكمال الموعد' : 'تم إلغاء الموعد';

    const notificationMessage = status === 'confirmed' ? `تم تأكيد موعدك مع د. ${doctorUser.name}` :
      status === 'completed' ? `تم إكمال موعدك مع د. ${doctorUser.name}` :
        `تم إلغاء موعدك مع د. ${doctorUser.name}`;

    await Notification.create({
      user: patientUser._id,
      title: notificationTitle,
      message: notificationMessage,
      type: 'appointment',
      relatedId: appointment._id.toString(),
    });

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

    const pageNum = Number(page);
    const limitNum = Number(limit);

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
    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    if (appointment.status === 'completed' || appointment.status === 'cancelled') {
      res.status(400).json({ message: 'لا يمكن إلغاء هذا الموعد' });
      return;
    }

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
          await doctor.save();
        }
      }
    }

    res.json({ success: true, message: 'تم إلغاء الموعد بنجاح' });
  } catch (error) {
    next(error);
  }
};
