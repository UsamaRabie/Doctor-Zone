import { Response, NextFunction } from 'express';
import Doctor from '../models/Doctor';
import User from '../models/User';
import Appointment from '../models/Appointment';
import Review from '../models/Review';
import { AuthRequest } from '../types';
import { analyzeSymptomsWithAI, getLocalSpecialties, SPECIALTY_SYNONYMS } from '../utils/gemini';

const SORTABLE_FIELDS = ['rating', 'consultationFee', 'experience', 'totalReviews', 'createdAt'];

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const DISCLAIMER = 'هذا اقتراح للتخصص المناسب وليس تشخيصاً طبياً. يرجى مراجعة الطبيب للتشخيص.';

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

async function ensureUpcomingSlots(doctor: any, force = false) {
  // Generating slots writes to the doctor document, so it does not run on every
  // page view: only when the window has gone stale or a schedule change asks
  // for it explicitly.
  const syncedAt = doctor.slotsSyncedOn ? new Date(doctor.slotsSyncedOn).getTime() : 0;
  const stale = !syncedAt || Date.now() - syncedAt > 6 * 60 * 60 * 1000;
  if (!force && !stale) return;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dayIndexMap: Record<string, number> = {
    saturday: 6, sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5,
  };
  let modified = false;

  if (!doctor.workingHours || doctor.workingHours.length === 0) return;

  const duration = doctor.slotDuration || 30;

  for (const wh of doctor.workingHours) {
    if (!wh.isAvailable) {
      if (wh.slots?.length > 0) { wh.slots = []; modified = true; }
      continue;
    }
    const targetDay = wh.day?.toLowerCase();
    const dayIndex = dayIndexMap[targetDay];
    if (dayIndex === undefined) continue;

    wh.slots = (wh.slots || []).filter((s: any) => s.date);

    if (!wh.startTime || !wh.endTime) continue;
    const [sh, sm] = wh.startTime.split(':').map(Number);
    const [eh, em] = wh.endTime.split(':').map(Number);
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;
    const expectedPerDate = Math.floor((endMin - startMin) / duration);

    for (let d = 0; d <= 60; d++) {
      const date = new Date(today);
      date.setDate(date.getDate() + d);
      if (date.getDay() !== dayIndex) continue;

      const ds = date.toDateString();
      const existingFree = (wh.slots || []).filter(
        (s: any) => s.date && new Date(s.date).toDateString() === ds && !s.isBooked && !s.isBlocked
      );

      if (existingFree.length === expectedPerDate) continue;

      for (const s of existingFree) {
        const idx = wh.slots.indexOf(s);
        if (idx !== -1) wh.slots.splice(idx, 1);
      }

      for (let m = startMin; m + duration <= endMin; m += duration) {
        const h = Math.floor(m / 60);
        const min = m % 60;
        const timeStr = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;

        const blockedSlots: string[] = wh.blockedSlots || [];
        const isBlockedTime = blockedSlots.includes(timeStr) || blockedSlots.includes(`${ds}_${timeStr}`);
        if (isBlockedTime) continue;

        const hasBookedOrBlocked = (wh.slots || []).some(
          (s: any) => (s.isBooked || s.isBlocked) && new Date(s.date).toDateString() === ds && s.startTime === timeStr
        );
        if (hasBookedOrBlocked) continue;

        wh.slots.push({
          date: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
          startTime: timeStr,
          endTime: `${String(Math.floor((m + duration) / 60)).padStart(2, '0')}:${String((m + duration) % 60).padStart(2, '0')}`,
          isBooked: false,
          isBlocked: false,
        });
      }
      modified = true;
    }
  }
  const future = new Date(today);
  future.setDate(future.getDate() + 60);
  const appointments = await Appointment.find({
    doctor: doctor._id,
    date: { $gte: today, $lte: future },
    status: { $ne: 'cancelled' },
  });
  for (const apt of appointments) {
    const key = `${new Date(apt.date).toDateString()}_${apt.startTime}`;
    for (const wh of doctor.workingHours) {
      for (const s of (wh.slots || [])) {
        if (s.isBlocked) continue;
        if (`${new Date(s.date).toDateString()}_${s.startTime}` === key) {
          if (!s.isBooked) { s.isBooked = true; modified = true; }
        }
      }
    }
  }
  doctor.slotsSyncedOn = new Date();
  if (modified) doctor.markModified('workingHours');
  await doctor.save();
}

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

    doctor = await Doctor.findById(doctor._id).populate('user', 'name email avatar');

    res.json({ success: true, doctor });
  } catch (error) {
    next(error);
  }
};

export const getDoctorAppointments = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const { status, date, page = '1', limit = '20' } = req.query;
    const query: any = { doctor: doctor._id };

    if (status) query.status = status;
    if (date) query.date = new Date(date as string);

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
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) { res.status(404).json({ message: 'الطبيب غير موجود' }); return; }

    await ensureUpcomingSlots(doctor);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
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
    for (const [, dayApts] of byDate) {
      dayApts.sort((a, b) => a.startTime.localeCompare(b.startTime));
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
          startTime: s.startTime,
          endTime: s.endTime,
          date: s.date,
          isBooked: s.isBooked || !!apt,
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
      Appointment.aggregate([
        { $match: { doctor: doctor._id, status: 'completed' } },
        { $group: { _id: { $month: '$date' }, count: { $sum: 1 }, revenue: { $sum: '$amount' } } },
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

export const updateSlot = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const { day, action, slot } = req.body;

    const workingDay = doctor.workingHours.find((wd) => wd.day === day);
    if (!workingDay) {
      res.status(404).json({ message: 'اليوم غير موجود' });
      return;
    }

    if (action === 'add') {
      workingDay.slots.push(slot);
    } else if (action === 'remove') {
      workingDay.slots = workingDay.slots.filter((s) => s._id?.toString() !== slot._id);
    } else if (action === 'block') {
      const existingSlot = workingDay.slots.find((s) => s._id?.toString() === slot._id);
      if (existingSlot) {
        existingSlot.isBlocked = !existingSlot.isBlocked;
      }
    }

    doctor.markModified('workingHours');
    await doctor.save();

    res.json({ success: true, workingHours: doctor.workingHours });
  } catch (error) {
    next(error);
  }
};

function generateSlotTimes(startTime: string, endTime: string, durationMinutes: number): { start: string; end: string }[] {
  const slots: { start: string; end: string }[] = [];
  const [startH, startM] = startTime.split(':').map(Number);
  const [endH, endM] = endTime.split(':').map(Number);
  let current = startH * 60 + startM;
  const end = endH * 60 + endM;
  while (current + durationMinutes <= end) {
    const next = current + durationMinutes;
    const sh = Math.floor(current / 60);
    const sm = current % 60;
    const eh = Math.floor(next / 60);
    const em = next % 60;
    slots.push({
      start: `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}`,
      end: `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`,
    });
    current = next;
  }
  return slots;
}

export const addTimeSlots = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const { date, startTime, endTime, duration } = req.body;
    const durationMinutes = duration || doctor.slotDuration || 30;
    const dayName = new Date(date).toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();

    let workingDay = doctor.workingHours.find((wd) => wd.day.toLowerCase() === dayName);
    if (!workingDay) {
      workingDay = {
        day: dayName,
        isAvailable: true,
        startTime,
        endTime,
        slots: [],
      };
      doctor.workingHours.push(workingDay);
    }

    workingDay.startTime = startTime;
    workingDay.endTime = endTime;

    const slotTimes = generateSlotTimes(startTime, endTime, durationMinutes);
    const existingDateStr = new Date(date).toDateString();
    const added: { start: string; end: string }[] = [];

    for (const slot of slotTimes) {
      const exists = workingDay.slots.find(
        (s) => s.date.toDateString() === existingDateStr && s.startTime === slot.start
      );
      if (!exists) {
        workingDay.slots.push({
          date: new Date(new Date(date).getFullYear(), new Date(date).getMonth(), new Date(date).getDate()),
          startTime: slot.start,
          endTime: slot.end,
          isBooked: false,
          isBlocked: false,
        });
        added.push(slot);
      }
    }

    if (added.length === 0) {
      res.status(400).json({ message: 'جميع المواعيد في هذا التوقيت موجودة مسبقاً' });
      return;
    }

    workingDay.isAvailable = true;
    doctor.markModified('workingHours');
    await doctor.save();

    res.status(201).json({ success: true, message: `تم إضافة ${added.length} موعد بنجاح` });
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

    const workingDayIdx = doctor.workingHours.findIndex((wd) => wd.day === day);
    if (workingDayIdx === -1) {
      res.status(404).json({ message: 'اليوم غير موجود' });
      return;
    }

    const wd = doctor.workingHours[workingDayIdx];
    const slot = wd.slots.find((s) => s._id?.toString() === slotId);
    if (!slot) {
      res.status(404).json({ message: 'الموعد غير موجود' });
      return;
    }

    const blockedKey = `${new Date(slot.date).toDateString()}_${slot.startTime}`;

    (wd.slots as any).pull(slot._id);
    if (!wd.blockedSlots) wd.blockedSlots = [];
    if (!wd.blockedSlots.includes(blockedKey)) {
      wd.blockedSlots.push(blockedKey);
    }

    doctor.markModified(`workingHours.${workingDayIdx}`);
    await doctor.save();

    const updatedDoctor = await Doctor.findById(doctor._id).select('workingHours slotDuration');

    res.json({ success: true, message: 'تم حذف الموعد بنجاح', workingHours: updatedDoctor?.workingHours || [] });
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
    }

    if (slotDuration && (slotDuration < 10 || slotDuration > 120)) {
      res.status(400).json({ message: 'مدة الكشف تكون بين 10 و 120 دقيقة' });
      return;
    }

    doctor.workingHours = days.map((d: any) => ({
      day: d.day,
      isAvailable: d.isAvailable,
      startTime: d.startTime || '09:00',
      endTime: d.endTime || '17:00',
      slots: [],
      blockedSlots: [],
    }));

    if (slotDuration) doctor.slotDuration = slotDuration;

    // The schedule just changed, so the rolling slot window is regenerated now.
    await ensureUpcomingSlots(doctor, true);

    res.json({ success: true, workingHours: doctor.workingHours, slotDuration: doctor.slotDuration });
  } catch (error) { next(error); }
};

export const toggleWorkingDay = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) { res.status(404).json({ message: 'الطبيب غير موجود' }); return; }

    const dayName = req.params.day?.toLowerCase();
    const wh = doctor.workingHours.find((wd) => wd.day === dayName);
    if (wh) {
      wh.isAvailable = !wh.isAvailable;
      if (!wh.isAvailable) wh.slots = [];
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

    const specialtyNames = SPECIALTY_SYNONYMS[detectedSpecialty] || [detectedSpecialty];
    const doctors = await Doctor.find({
      isApproved: true,
      $or: specialtyNames.map((s) => ({ specialty: new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') })),
    })
      .populate('user', 'name email avatar')
      .sort('-rating')
      .limit(limit);

    const isAI = !!process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your-gemini-api-key';

    res.json({
      success: true,
      suggestions: getLocalSpecialties().map((s) => ({ specialty: s, score: s === detectedSpecialty ? 10 : 0 })),
      detectedSpecialty,
      doctors,
      disclaimer: DISCLAIMER,
      message: isAI
        ? `🧠 الذكاء الاصطناعي يحلل الأعراض... بناءً على ذلك نوصي بتخصص: ${detectedSpecialty}`
        : `بناءً على الأعراض التي أدخلتها، نوصي بتخصص: ${detectedSpecialty}`,
    });
  } catch (error) {
    next(error);
  }
};

