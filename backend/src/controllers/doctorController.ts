import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Doctor from '../models/Doctor';
import User from '../models/User';
import Appointment from '../models/Appointment';
import Patient from '../models/Patient';
import Review from '../models/Review';
import { AuthRequest } from '../types';
import { analyzeSymptomsWithAI, getLocalSpecialties, SPECIALTY_SYNONYMS, canonicalSpecialty } from '../utils/gemini';
import {
  buildSlotTimes,
  dayNameOf,
  ensureUpcomingSlots,
  findSlotFor,
  findWorkingDay,
  localDateKey,
  parseDateOnly,
  slotKey,
  startOfToday,
} from '../utils/slots';

const SORTABLE_FIELDS = ['rating', 'consultationFee', 'experience', 'totalReviews', 'createdAt'];

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const DISCLAIMER = 'هذا اقتراح للتخصص المناسب وليس تشخيصاً طبياً. يرجى مراجعة الطبيب للتشخيص.';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * The doctor a signed-in user acts for: their own profile for a doctor, the
 * linked doctor for an assistant. Nobody else has one.
 */
const getScopedDoctor = async (req: AuthRequest) => {
  if (req.user?.role === 'doctor') return Doctor.findOne({ user: req.user.id });
  if (req.user?.role === 'assistant' && req.user.doctorId) return Doctor.findById(req.user.doctorId);
  return null;
};

export const getDoctors = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const {
      specialty,
      location,
      minExperience,
      maxExperience,
      minFee,
      maxFee,
      minRating,
      search,
      page = '1',
      limit = '12',
      sort = '-rating',
    } = req.query;

    const query: any = { isApproved: true };

    if (req.query.gender) query.gender = req.query.gender;
    if (specialty) query.specialty = { $regex: escapeRegex(String(specialty)), $options: 'i' };
    if (location) query.clinicLocation = { $regex: escapeRegex(String(location)), $options: 'i' };
    if (minExperience || maxExperience) {
      query.experience = {};
      if (minExperience) query.experience.$gte = Number(minExperience);
      if (maxExperience) query.experience.$lte = Number(maxExperience);
    }
    if (minFee || maxFee) {
      query.consultationFee = {};
      if (minFee) query.consultationFee.$gte = Number(minFee);
      if (maxFee) query.consultationFee.$lte = Number(maxFee);
    }
    if (minRating) query.rating = { $gte: Number(minRating) };
    if (search) {
      const searchPattern = escapeRegex(String(search));
      const matchingUsers = await User.find({ name: { $regex: searchPattern, $options: 'i' } }).select('_id');
      const userIds = matchingUsers.map((u) => u._id);
      query.$or = [
        { user: { $in: userIds } },
        { specialty: { $regex: searchPattern, $options: 'i' } },
        { clinicLocation: { $regex: searchPattern, $options: 'i' } },
        { bio: { $regex: searchPattern, $options: 'i' } },
      ];
    }

    const pageNum = Math.max(Number(page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(limit) || 12, 1), 50);
    const skip = (pageNum - 1) * limitNum;

    // Only known fields can be sorted on, so the query string cannot pick an
    // arbitrary field or direction.
    const requestedSort = typeof sort === 'string' ? sort : '';
    const sortField = requestedSort.replace(/^-/, '');
    const sortBy = SORTABLE_FIELDS.includes(sortField) ? requestedSort : '-rating';

    const [doctors, total] = await Promise.all([
      Doctor.find(query)
        .populate('user', 'name email avatar')
        .sort(sortBy)
        .skip(skip)
        .limit(limitNum),
      Doctor.countDocuments(query),
    ]);

    res.json({
      success: true,
      doctors,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getMyDoctorProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id })
      .populate('user', 'name email avatar phone')
      .populate({
        path: 'reviews',
        model: 'Review',
        populate: { path: 'patient', populate: { path: 'user', select: 'name avatar' } },
      });

    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    res.json({ success: true, doctor });
  } catch (error) {
    next(error);
  }
};

export const getDoctorById = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findById(req.params.id)
      .populate('user', 'name avatar')
      .populate({
        path: 'reviews',
        model: 'Review',
        populate: { path: 'patient', populate: { path: 'user', select: 'name avatar' } },
      });

    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    await ensureUpcomingSlots(doctor);

    res.json({ success: true, doctor });
  } catch (error) {
    next(error);
  }
};

export const updateDoctorProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    let doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    // `workingHours` is deliberately not updatable here: schedule changes go
    // through the slot endpoints, which keep booked flags and blocked times
    // consistent. Accepting the whole array let a doctor wipe other patients'
    // bookings.
    const updateFields = [
      'specialty', 'qualifications', 'certifications', 'experience',
      'bio', 'clinicLocation', 'consultationFee', 'slotDuration',
    ];

    let slotDurationChanged = false;
    const doc = doctor;
    updateFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        if (field === 'slotDuration') {
          const newVal = Number(req.body[field]);
          if (newVal !== doc.slotDuration) slotDurationChanged = true;
        }
        (doc as any)[field] = req.body[field];
      }
    });

    if (slotDurationChanged) {
      // Free slots are rebuilt at the new length; booked ones stay put so the
      // patients who hold them keep their time.
      for (const wh of doctor.workingHours) {
        if (wh.slots) wh.slots = wh.slots.filter((s: any) => s.isBooked);
      }
    }

    if (req.file) {
      const user = await User.findById(req.user?.id);
      if (user) {
        user.avatar = (req.file as any).path;
        await user.save();
      }
    }

    if (slotDurationChanged) doctor.markModified('workingHours');
    await doctor.save();

    if (slotDurationChanged) await ensureUpcomingSlots(doctor, true);

    doctor = await Doctor.findById(doctor._id).populate('user', 'name email avatar');

    res.json({ success: true, doctor });
  } catch (error) {
    next(error);
  }
};

/**
 * The doctor's own patient list: everyone they have an appointment with, not
 * only the visits already completed, so a new booking shows up as soon as it is
 * accepted.
 */
export const getDoctorPatients = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const appointments = await Appointment.find({ doctor: doctor._id, status: { $ne: 'cancelled' } })
      .select('patient date status familyMemberName')
      .lean();

    const now = Date.now();
    const byPatient = new Map<string, { patient: any; appointmentCount: number; lastVisit: Date | null; nextVisit: Date | null; hasConfirmed: boolean }>();
    for (const appointment of appointments as any[]) {
      const key = String(appointment.patient);
      const entry = byPatient.get(key) || { patient: appointment.patient, appointmentCount: 0, lastVisit: null, nextVisit: null, hasConfirmed: false };
      entry.appointmentCount += 1;
      // The patient file opens only for a confirmed or completed visit, so the
      // list says which patients have one instead of linking to a dead end.
      if (appointment.status === 'confirmed' || appointment.status === 'completed') entry.hasConfirmed = true;
      const when = new Date(appointment.date).getTime();
      if (when <= now) {
        if (!entry.lastVisit || when > new Date(entry.lastVisit).getTime()) entry.lastVisit = appointment.date;
      } else if (appointment.status === 'pending' || appointment.status === 'confirmed') {
        if (!entry.nextVisit || when < new Date(entry.nextVisit).getTime()) entry.nextVisit = appointment.date;
      }
      byPatient.set(key, entry);
    }

    const patients = await Patient.find({ _id: { $in: [...byPatient.keys()] } })
      .populate('user', 'name email avatar phone');

    const search = String(req.query.search || '').trim().toLowerCase();
    const rows = patients
      .map((patient: any) => {
        const entry = byPatient.get(patient._id.toString());
        return {
          _id: patient._id,
          user: patient.user,
          gender: patient.gender,
          dateOfBirth: patient.dateOfBirth,
          bloodGroup: patient.bloodGroup,
          appointmentCount: entry?.appointmentCount || 0,
          lastVisit: entry?.lastVisit || null,
          nextVisit: entry?.nextVisit || null,
          hasConfirmed: entry?.hasConfirmed || false,
        };
      })
      .filter((row: any) => {
        if (!search) return true;
        const haystack = `${row.user?.name || ''} ${row.user?.email || ''} ${row.user?.phone || ''}`.toLowerCase();
        return haystack.includes(search);
      })
      .sort((a: any, b: any) => {
        const aTime = new Date(a.nextVisit || a.lastVisit || 0).getTime();
        const bTime = new Date(b.nextVisit || b.lastVisit || 0).getTime();
        return bTime - aTime;
      });

    res.json({ success: true, patients: rows });
  } catch (error) {
    next(error);
  }
};

/** Public numbers for the landing page, counted from the data itself. */
export const getPublicStats = async (_req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const [doctors, specialties, appointments, patients] = await Promise.all([
      Doctor.countDocuments({ isApproved: true }),
      Doctor.distinct('specialty', { isApproved: true, specialty: { $nin: ['', null] } }),
      Appointment.countDocuments({}),
      Patient.countDocuments({}),
    ]);

    res.json({
      success: true,
      stats: {
        doctors,
        specialties: specialties.length,
        appointments,
        patients,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getDoctorAppointments = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await getScopedDoctor(req);
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const { status, date, page = '1', limit = '20' } = req.query;
    const query: any = { doctor: doctor._id };

    if (status) query.status = status;
    if (date) {
      // A calendar day, not an exact timestamp: stored dates are midnight in
      // whichever timezone wrote them.
      const day = parseDateOnly(String(date));
      query.date = {
        $gte: new Date(day.getTime() - 24 * 60 * 60 * 1000),
        $lte: new Date(day.getTime() + 36 * 60 * 60 * 1000),
      };
    }

    const pageNum = Math.max(Number(page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(limit) || 20, 1), 100);

    const appointments = await Appointment.find(query)
      .populate({
        path: 'patient',
        populate: { path: 'user', select: 'name email avatar phone' },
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

export const getDoctorWeeklyView = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await getScopedDoctor(req);
    if (!doctor) { res.status(404).json({ message: 'الطبيب غير موجود' }); return; }

    await ensureUpcomingSlots(doctor);

    const today = startOfToday();
    const endDate = new Date(today);
    endDate.setDate(endDate.getDate() + 6);

    const appointments = await Appointment.find({
      doctor: doctor._id,
      date: { $gte: today, $lte: endDate },
      status: { $ne: 'cancelled' },
    })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name phone avatar' } })
      .lean();

    const aptMap = new Map<string, any>();
    const queueMap = new Map<string, number>();
    const byDate = new Map<string, any[]>();
    for (const apt of appointments) {
      const ds = new Date(apt.date).toDateString();
      const key = `${ds}_${apt.startTime}`;
      aptMap.set(key, apt);
      if (!byDate.has(ds)) byDate.set(ds, []);
      byDate.get(ds)!.push(apt);
    }
    // Same order as the queue numbers stored on the appointments: time of day,
    // then the order they were booked in.
    for (const [, dayApts] of byDate) {
      dayApts.sort((a, b) =>
        a.startTime.localeCompare(b.startTime) ||
        new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
      );
      dayApts.forEach((apt, i) => {
        queueMap.set(`${new Date(apt.date).toDateString()}_${apt.startTime}`, i + 1);
      });
    }

    const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const dayNamesArabic = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const weeklyView: any[] = [];

    for (let d = 0; d < 7; d++) {
      const date = new Date(today);
      date.setDate(date.getDate() + d);
      const dayIndex = date.getDay();
      const wh = doctor.workingHours?.find((w: any) => w.day?.toLowerCase() === dayNames[dayIndex]);

      if (!wh || !wh.isAvailable) {
        weeklyView.push({ date: date.toISOString(), dayName: dayNamesArabic[dayIndex], isAvailable: false, slots: [] });
        continue;
      }

      const daySlots = (wh.slots || [])
        .filter((s: any) => s.date && new Date(s.date).toDateString() === date.toDateString())
        .sort((a: any, b: any) => a.startTime.localeCompare(b.startTime));

      const slots = daySlots.map((s: any) => {
        const key = `${new Date(s.date).toDateString()}_${s.startTime}`;
        const apt = aptMap.get(key);
        return {
          slotId: s._id,
          startTime: s.startTime,
          endTime: s.endTime,
          date: s.date,
          isBooked: s.isBooked || !!apt,
          isBlocked: s.isBlocked,
          appointment: apt ? {
            _id: apt._id,
            status: apt.status,
            patientId: (apt.patient as any)?._id,
            patientName: (apt.patient as any)?.user?.name || 'مريض',
            patientAvatar: (apt.patient as any)?.user?.avatar,
            patientPhone: (apt.patient as any)?.user?.phone,
            reason: apt.reason,
            queueNumber: queueMap.get(key) || apt.queueNumber,
            familyMemberId: apt.familyMemberId,
            familyMemberName: apt.familyMemberName,
            familyMemberRelation: apt.familyMemberRelation,
          } : null,
        };
      });

      weeklyView.push({ date: date.toISOString(), dayName: dayNamesArabic[dayIndex], isAvailable: true, slots });
    }

    res.json({ success: true, weeklyView });
  } catch (error) {
    next(error);
  }
};

export const getDoctorStats = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    // Dates are stored at local midnight, which is the previous evening in UTC,
    // so a booking on the 1st would land in the previous month's bar. Group the
    // chart in the server's own timezone, the same one the rest of the page uses.
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

    const [
      totalAppointments,
      completedAppointments,
      pendingAppointments,
      confirmedAppointments,
      cancelledAppointments,
      monthlyAppointments,
      thisMonthCompleted,
      lastMonthCompleted,
      allCompleted,
    ] = await Promise.all([
      Appointment.countDocuments({ doctor: doctor._id }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'completed' }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'pending' }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'confirmed' }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'cancelled' }),
      // The chart is "monthly appointments", so it counts every booking that was
      // not cancelled, not just the completed ones; money still only comes from
      // the completed visits.
      Appointment.aggregate([
        { $match: { doctor: doctor._id, status: { $ne: 'cancelled' } } },
        {
          $group: {
            _id: { $month: { date: '$date', timezone } },
            count: { $sum: 1 },
            revenue: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, '$amount', 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Appointment.find({ doctor: doctor._id, status: 'completed', date: { $gte: startOfMonth } }).lean(),
      Appointment.find({ doctor: doctor._id, status: 'completed', date: { $gte: startOfLastMonth, $lte: endOfLastMonth } }).lean(),
      Appointment.find({ doctor: doctor._id, status: 'completed' }).select('patient familyMemberId date').lean(),
    ]);

    const totalRevenue = monthlyAppointments.reduce((sum, m) => sum + m.revenue, 0);
    const thisMonthRevenue = thisMonthCompleted.reduce((sum, a: any) => sum + a.amount, 0);
    const lastMonthRevenue = lastMonthCompleted.reduce((sum, a: any) => sum + a.amount, 0);

    const revenueGrowth = lastMonthRevenue > 0
      ? ((thisMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100
      : 0;

    // Person key = patientId|familyMemberId (empty string for self)
    const personKey = (a: any) => `${a.patient.toString()}|${a.familyMemberId || ''}`;

    const allPersonKeys = [...new Set(allCompleted.map(personKey))].length;

    const thisMonthKeys = new Set(thisMonthCompleted.map(personKey));
    const allBeforeKeys = new Set(
      allCompleted.filter((a: any) => new Date(a.date) < startOfMonth).map(personKey)
    );

    const newPersonsThisMonth = [...thisMonthKeys].filter((k) => !allBeforeKeys.has(k)).length;
    const returningPersonsThisMonth = thisMonthKeys.size - newPersonsThisMonth;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todayAppointments = await Appointment.countDocuments({
      doctor: doctor._id,
      date: { $gte: today, $lt: tomorrow },
      status: { $nin: ['cancelled'] },
    });

    res.json({
      success: true,
      stats: {
        totalAppointments,
        completedAppointments,
        pendingAppointments,
        confirmedAppointments,
        cancelledAppointments,
        totalPatients: allPersonKeys,
        totalRevenue,
        monthlyAppointments,
        thisMonth: {
          completed: thisMonthCompleted.length,
          revenue: thisMonthRevenue,
          revenueGrowth,
          newPatients: newPersonsThisMonth,
          returningPatients: returningPersonsThisMonth,
          totalPatients: thisMonthKeys.size,
        },
        todayAppointments,
      },
    });
  } catch (error) {
    next(error);
  }
};

/** Removes slots that ended up duplicated for the same date and time. */
const removeDuplicateSlots = async (doctorId: any, dayName: string): Promise<void> => {
  const doc: any = await Doctor.findById(doctorId).select('workingHours');
  const wd = doc?.workingHours?.find((w: any) => w.day === dayName);
  if (!wd) return;

  const seen = new Set<string>();
  const extra: any[] = [];
  for (const slot of wd.slots || []) {
    if (!slot.date) continue;
    const key = `${localDateKey(new Date(slot.date))}_${slot.startTime}`;
    if (seen.has(key) && !slot.isBooked) extra.push(slot._id);
    else seen.add(key);
  }
  if (extra.length === 0) return;

  await Doctor.updateOne(
    { _id: doctorId },
    { $pull: { 'workingHours.$[d].slots': { _id: { $in: extra } } } },
    { arrayFilters: [{ 'd.day': dayName }] }
  );
};

export const updateSlot = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const { day, action, slot } = req.body;

    const workingDay = findWorkingDay(doctor, String(day || ''));
    if (!workingDay) {
      res.status(404).json({ message: 'اليوم غير موجود' });
      return;
    }

    if (action === 'add') {
      const target = parseDateOnly(slot?.date);
      if (Number.isNaN(target.getTime()) || !TIME_RE.test(String(slot?.startTime)) || !TIME_RE.test(String(slot?.endTime))) {
        res.status(400).json({ message: 'بيانات الموعد غير صحيحة' });
        return;
      }
      const existing = (workingDay.slots || []).find(
        (s: any) => s.date && new Date(s.date).toDateString() === target.toDateString() && s.startTime === slot.startTime
      );
      if (existing) {
        res.status(400).json({ message: 'هذا الموعد موجود مسبقاً' });
        return;
      }
      const key = slotKey(target, slot.startTime);
      await Doctor.updateOne(
        { _id: doctor._id },
        {
          $push: { 'workingHours.$[d].slots': { _id: new mongoose.Types.ObjectId(), date: target, startTime: slot.startTime, endTime: slot.endTime, isBooked: false, isBlocked: false } },
          $pull: { 'workingHours.$[d].blockedSlots': key },
        },
        { arrayFilters: [{ 'd.day': workingDay.day }] }
      );
      await removeDuplicateSlots(doctor._id, workingDay.day);
    } else if (action === 'remove') {
      const target = (workingDay.slots || []).find((s: any) => s._id?.toString() === String(slot?._id));
      if (!target) {
        res.status(404).json({ message: 'الموعد غير موجود' });
        return;
      }
      if (target.isBooked) {
        res.status(400).json({ message: 'هذا الموعد محجوز. ألغِ الحجز أولاً' });
        return;
      }
      const key = slotKey(target.date, target.startTime);
      await Doctor.updateOne(
        { _id: doctor._id, 'workingHours': { $elemMatch: { day: workingDay.day, slots: { $elemMatch: { _id: target._id, isBooked: false } } } } },
        {
          $pull: { 'workingHours.$[d].slots': { _id: target._id } },
          $addToSet: { 'workingHours.$[d].blockedSlots': key },
        },
        { arrayFilters: [{ 'd.day': workingDay.day }] }
      );
    } else if (action === 'block') {
      const target = (workingDay.slots || []).find((s: any) => s._id?.toString() === String(slot?._id));
      if (!target) {
        res.status(404).json({ message: 'الموعد غير موجود' });
        return;
      }
      if (target.isBooked) {
        res.status(400).json({ message: 'لا يمكن تعطيل موعد محجوز' });
        return;
      }
      await Doctor.updateOne(
        { _id: doctor._id },
        { $set: { 'workingHours.$[d].slots.$[s].isBlocked': !target.isBlocked } },
        { arrayFilters: [{ 'd.day': workingDay.day }, { 's._id': target._id }] }
      );
    } else {
      res.status(400).json({ message: 'إجراء غير معروف' });
      return;
    }

    const updated = await Doctor.findById(doctor._id).select('workingHours');
    res.json({ success: true, workingHours: updated?.workingHours || [] });
  } catch (error) {
    next(error);
  }
};

export const addTimeSlots = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const { date, startTime, endTime, duration } = req.body;

    const target = parseDateOnly(date);
    if (Number.isNaN(target.getTime())) {
      res.status(400).json({ message: 'التاريخ غير صحيح' });
      return;
    }
    if (target.getTime() < startOfToday().getTime()) {
      res.status(400).json({ message: 'لا يمكن إضافة مواعيد في تاريخ سابق' });
      return;
    }
    if (!TIME_RE.test(String(startTime)) || !TIME_RE.test(String(endTime))) {
      res.status(400).json({ message: 'وقت البداية والنهاية غير صحيح' });
      return;
    }

    const [sh, sm] = String(startTime).split(':').map(Number);
    const [eh, em] = String(endTime).split(':').map(Number);
    if (eh * 60 + em <= sh * 60 + sm) {
      res.status(400).json({ message: 'وقت النهاية يجب أن يكون بعد وقت البداية' });
      return;
    }

    const durationMinutes = Number(duration) || doctor.slotDuration || 30;
    const dayName = dayNameOf(target);
    let workingDay = findWorkingDay(doctor, dayName);

    // Adding slots for one date must not rewrite the weekly template: that
    // changed the hours for every other date of the same weekday.
    if (!workingDay) {
      await Doctor.updateOne(
        { _id: doctor._id },
        { $push: { workingHours: { day: dayName, isAvailable: true, startTime, endTime, slots: [], blockedSlots: [] } } }
      );
      const reloaded = await Doctor.findById(doctor._id);
      workingDay = findWorkingDay(reloaded, dayName);
      if (!workingDay) {
        res.status(500).json({ message: 'تعذر إنشاء يوم الدوام' });
        return;
      }
    }

    const slotTimes = buildSlotTimes(startTime, endTime, durationMinutes);
    const existingKeys = new Set(
      (workingDay.slots || [])
        .filter((s: any) => s.date && new Date(s.date).toDateString() === target.toDateString())
        .map((s: any) => s.startTime)
    );

    const toAdd = slotTimes
      .filter((t) => !existingKeys.has(t.start))
      .map((t) => ({
        _id: new mongoose.Types.ObjectId(),
        date: target,
        startTime: t.start,
        endTime: t.end,
        isBooked: false,
        isBlocked: false,
      }));

    if (toAdd.length === 0) {
      res.status(400).json({ message: 'جميع المواعيد في هذا التوقيت موجودة مسبقاً' });
      return;
    }

    // Re-adding a time the doctor had deleted for this date un-deletes it.
    const clearedKeys = toAdd.map((t) => slotKey(target, t.startTime));

    await Doctor.updateOne(
      { _id: doctor._id },
      {
        $push: { 'workingHours.$[d].slots': { $each: toAdd } },
        $pull: { 'workingHours.$[d].blockedSlots': { $in: clearedKeys } },
      },
      { arrayFilters: [{ 'd.day': workingDay.day }] }
    );
    await removeDuplicateSlots(doctor._id, workingDay.day);

    res.status(201).json({ success: true, message: `تم إضافة ${toAdd.length} موعد بنجاح` });
  } catch (error) {
    next(error);
  }
};

export const deleteTimeSlot = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const { slotId, day } = req.params;

    const workingDay = findWorkingDay(doctor, day);
    if (!workingDay) {
      res.status(404).json({ message: 'اليوم غير موجود' });
      return;
    }

    const slot = (workingDay.slots || []).find((s: any) => s._id?.toString() === slotId);
    if (!slot) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    if (slot.isBooked) {
      res.status(400).json({ message: 'هذا الموعد محجوز. ألغِ الحجز أولاً ثم احذفه' });
      return;
    }

    const key = slotKey(slot.date, slot.startTime);

    // One atomic update on one document: it either removes this single slot and
    // records that it was deleted for this date only, or it does nothing
    // because a booking took the slot in the same moment.
    const result = await Doctor.updateOne(
      {
        _id: doctor._id,
        'workingHours': { $elemMatch: { day: workingDay.day, slots: { $elemMatch: { _id: slot._id, isBooked: false } } } },
      },
      {
        $pull: { 'workingHours.$[d].slots': { _id: slot._id } },
        $addToSet: { 'workingHours.$[d].blockedSlots': key },
      },
      { arrayFilters: [{ 'd.day': workingDay.day }] }
    );

    if (result.modifiedCount === 0) {
      res.status(409).json({ message: 'تم حجز هذا الموعد للتو، لم يتم حذفه' });
      return;
    }

    const updated = await Doctor.findById(doctor._id).select('workingHours');
    res.json({ success: true, message: 'تم حذف الموعد', workingHours: updated?.workingHours || [] });
  } catch (error) {
    next(error);
  }
};

export const restoreTimeSlot = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const { day, date, startTime } = req.body;
    const target = parseDateOnly(date);
    if (Number.isNaN(target.getTime()) || !TIME_RE.test(String(startTime))) {
      res.status(400).json({ message: 'بيانات الموعد غير صحيحة' });
      return;
    }

    const workingDay = findWorkingDay(doctor, String(day || dayNameOf(target)));
    if (!workingDay) {
      res.status(404).json({ message: 'اليوم غير موجود' });
      return;
    }

    const key = slotKey(target, startTime);
    if (!(workingDay.blockedSlots || []).includes(key)) {
      res.status(400).json({ message: 'هذا الموعد غير محذوف' });
      return;
    }

    const alreadyThere = (workingDay.slots || []).some(
      (s: any) => s.date && new Date(s.date).toDateString() === target.toDateString() && s.startTime === startTime
    );
    if (alreadyThere) {
      await Doctor.updateOne(
        { _id: doctor._id },
        { $pull: { 'workingHours.$[d].blockedSlots': key } },
        { arrayFilters: [{ 'd.day': workingDay.day }] }
      );
      res.status(400).json({ message: 'هذا الموعد موجود مسبقاً' });
      return;
    }

    const duration = doctor.slotDuration || 30;
    const template = buildSlotTimes(workingDay.startTime, workingDay.endTime, duration)
      .find((t) => t.start === startTime);
    let endTime = template?.end;
    if (!endTime) {
      const [h, m] = String(startTime).split(':').map(Number);
      const end = h * 60 + m + duration;
      endTime = `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
    }

    await Doctor.updateOne(
      { _id: doctor._id },
      {
        $push: {
          'workingHours.$[d].slots': {
            _id: new mongoose.Types.ObjectId(),
            date: target,
            startTime,
            endTime,
            isBooked: false,
            isBlocked: false,
          },
        },
        $pull: { 'workingHours.$[d].blockedSlots': key },
      },
      { arrayFilters: [{ 'd.day': workingDay.day }] }
    );
    await removeDuplicateSlots(doctor._id, workingDay.day);

    const updated = await Doctor.findById(doctor._id).select('workingHours');
    res.json({ success: true, message: 'تم استرجاع الموعد', workingHours: updated?.workingHours || [] });
  } catch (error) {
    next(error);
  }
};

export const getDeletedSlots = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const today = startOfToday();
    const limit = new Date(today);
    limit.setDate(limit.getDate() + 14);

    const deleted: { day: string; date: string; startTime: string; key: string }[] = [];
    for (const wh of doctor.workingHours || []) {
      for (const key of wh.blockedSlots || []) {
        const cut = key.lastIndexOf('_');
        if (cut === -1) continue;
        const datePart = key.slice(0, cut);
        const startTime = key.slice(cut + 1);
        const date = new Date(datePart);
        if (Number.isNaN(date.getTime())) continue;
        if (date.getTime() < today.getTime() || date.getTime() > limit.getTime()) continue;
        deleted.push({ day: wh.day, date: date.toISOString(), startTime, key });
      }
    }

    deleted.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime() || a.startTime.localeCompare(b.startTime));
    res.json({ success: true, deletedSlots: deleted });
  } catch (error) {
    next(error);
  }
};

export const saveWorkingDays = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) { res.status(404).json({ message: 'الطبيب غير موجود' }); return; }

    const { days, slotDuration } = req.body;

    if (!Array.isArray(days) || days.length === 0) {
      res.status(400).json({ message: 'اختر يوم دوام واحد على الأقل' });
      return;
    }

    const validDays = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
    for (const d of days) {
      if (!validDays.includes(d.day)) {
        res.status(400).json({ message: `اليوم ${d.day} غير صحيح` });
        return;
      }
      if (d.isAvailable && (!d.startTime || !d.endTime)) {
        res.status(400).json({ message: `حدد وقت البدء والانتهاء ليوم ${d.day}` });
        return;
      }
      if (d.isAvailable && (!TIME_RE.test(String(d.startTime)) || !TIME_RE.test(String(d.endTime)))) {
        res.status(400).json({ message: `وقت اليوم ${d.day} غير صحيح` });
        return;
      }
    }

    if (slotDuration && (slotDuration < 10 || slotDuration > 120)) {
      res.status(400).json({ message: 'مدة الكشف تكون بين 10 و 120 دقيقة' });
      return;
    }

    // Booked slots and the record of deleted times survive a schedule change:
    // the free slots are rebuilt from the new hours, the patients who already
    // hold a time keep it.
    doctor.workingHours = days.map((d: any) => {
      const previous: any = (doctor.workingHours || []).find((w: any) => w.day === d.day);
      const booked = ((previous?.slots || []) as any[])
        .filter((s: any) => s.isBooked)
        .map((s: any) => (typeof s.toObject === 'function' ? s.toObject() : s));
      return {
        day: d.day,
        isAvailable: d.isAvailable,
        startTime: d.startTime || '09:00',
        endTime: d.endTime || '17:00',
        slots: booked,
        blockedSlots: previous?.blockedSlots || [],
      };
    });

    if (slotDuration) doctor.slotDuration = slotDuration;

    // The schedule just changed, so the rolling slot window is regenerated now.
    doctor.markModified('workingHours');
    await doctor.save();
    await ensureUpcomingSlots(doctor, true);

    res.json({ success: true, workingHours: doctor.workingHours, slotDuration: doctor.slotDuration });
  } catch (error) { next(error); }
};

export const toggleWorkingDay = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) { res.status(404).json({ message: 'الطبيب غير موجود' }); return; }

    const dayName = String(req.params.day || '').toLowerCase();
    const wh = findWorkingDay(doctor, dayName);

    if (wh) {
      wh.isAvailable = !wh.isAvailable;
      if (!wh.isAvailable) {
        // Turning a day off clears its free slots. Times someone already booked
        // stay in the schedule so those patients are not quietly dropped.
        wh.slots = (wh.slots || []).filter((s: any) => s.isBooked);
      }
    } else {
      doctor.workingHours.push({
        day: dayName,
        isAvailable: true,
        startTime: '09:00',
        endTime: '17:00',
        slots: [],
        blockedSlots: [],
      } as any);
    }
    doctor.markModified('workingHours');
    await doctor.save();

    if (wh?.isAvailable) await ensureUpcomingSlots(doctor, true);

    res.json({ success: true, workingHours: doctor.workingHours });
  } catch (error) { next(error); }
};

export const smartSearch = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { q } = req.query;
    if (!q || typeof q !== 'string') {
      res.status(400).json({ message: 'يرجى إدخال الأعراض' });
      return;
    }

    const detectedSpecialty = await analyzeSymptomsWithAI(q);
    if (!detectedSpecialty) {
      const doctors = await Doctor.find({ isApproved: true })
        .populate('user', 'name email avatar')
        .limit(20);
      res.json({ success: true, suggestions: [], doctors, message: 'لم نتمكن من تحديد التخصص بدقة، إليك جميع الأطباء المتاحين', disclaimer: DISCLAIMER });
      return;
    }

    const limit = Math.min(Math.max(Number(req.query.limit) || 12, 1), 50);

    // The matcher answers with a short key ('قلبية'); every screen shows the
    // one canonical name the doctor profile stores ('قلب وأوعية دموية').
    const specialtyName = canonicalSpecialty(detectedSpecialty);
    const specialtyNames = SPECIALTY_SYNONYMS[detectedSpecialty] || [detectedSpecialty, specialtyName];
    const doctors = await Doctor.find({
      isApproved: true,
      $or: specialtyNames.map((s) => ({ specialty: new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') })),
    })
      .populate('user', 'name email avatar')
      .sort('-rating')
      .limit(limit);

    const isAI = !!process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your-gemini-api-key';

    // An "alternative" is only listed when its own keywords actually appear in
    // what the patient wrote; otherwise the suggestion is just noise.
    const query = q.toLowerCase();
    const alternatives = getLocalSpecialties()
      .filter((s) => s !== detectedSpecialty)
      .filter((s) => (SPECIALTY_SYNONYMS[s] || [s]).some((word) => word.length >= 3 && query.includes(word.toLowerCase())))
      .slice(0, 3)
      .map((s) => ({ specialty: canonicalSpecialty(s), score: 5 }));

    res.json({
      success: true,
      suggestions: [{ specialty: specialtyName, score: 10 }, ...alternatives],
      detectedSpecialty: specialtyName,
      doctors,
      disclaimer: DISCLAIMER,
      message: isAI
        ? `🧠 الذكاء الاصطناعي يحلل الأعراض... بناءً على ذلك نوصي بتخصص: ${specialtyName}`
        : `بناءً على الأعراض التي أدخلتها، نوصي بتخصص: ${specialtyName}`,
    });
  } catch (error) {
    next(error);
  }
};
