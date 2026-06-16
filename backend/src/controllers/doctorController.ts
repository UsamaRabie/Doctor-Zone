import { Response, NextFunction } from 'express';
import Doctor from '../models/Doctor';
import User from '../models/User';
import Appointment from '../models/Appointment';
import Review from '../models/Review';
import { AuthRequest } from '../types';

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

    if (specialty) query.specialty = { $regex: specialty, $options: 'i' };
    if (location) query.clinicLocation = { $regex: location, $options: 'i' };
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
      const matchingUsers = await User.find({
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { email: { $regex: search, $options: 'i' } },
        ],
      }).select('_id');
      const userIds = matchingUsers.map((u) => u._id);
      query.$or = [
        { user: { $in: userIds } },
        { specialty: { $regex: search, $options: 'i' } },
        { clinicLocation: { $regex: search, $options: 'i' } },
        { bio: { $regex: search, $options: 'i' } },
      ];
    }

    const pageNum = Number(page);
    const limitNum = Number(limit);
    const skip = (pageNum - 1) * limitNum;

    const [doctors, total] = await Promise.all([
      Doctor.find(query)
        .populate('user', 'name email avatar')
        .sort(sort as string)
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

export const updateDoctorProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    let doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const updateFields = [
      'specialty', 'qualifications', 'certifications', 'experience',
      'bio', 'clinicLocation', 'consultationFee', 'workingHours',
    ];

    updateFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        (doctor as any)[field] = req.body[field];
      }
    });

    if (req.file) {
      const user = await User.findById(req.user?.id);
      if (user) {
        user.avatar = (req.file as any).path;
        await user.save();
      }
    }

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

    const pageNum = Number(page);
    const limitNum = Number(limit);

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

export const getDoctorStats = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findOne({ user: req.user?.id });
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    const [
      totalAppointments,
      completedAppointments,
      pendingAppointments,
      confirmedAppointments,
      cancelledAppointments,
      totalPatients,
      monthlyAppointments,
    ] = await Promise.all([
      Appointment.countDocuments({ doctor: doctor._id }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'completed' }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'pending' }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'confirmed' }),
      Appointment.countDocuments({ doctor: doctor._id, status: 'cancelled' }),
      Appointment.distinct('patient', { doctor: doctor._id }),
      Appointment.aggregate([
        { $match: { doctor: doctor._id, status: 'completed' } },
        {
          $group: {
            _id: { $month: '$date' },
            count: { $sum: 1 },
            revenue: { $sum: '$amount' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
    ]);

    const totalRevenue = monthlyAppointments.reduce((sum, m) => sum + m.revenue, 0);

    res.json({
      success: true,
      stats: {
        totalAppointments,
        completedAppointments,
        pendingAppointments,
        confirmedAppointments,
        cancelledAppointments,
        totalPatients: totalPatients.length,
        totalRevenue,
        monthlyAppointments,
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

    await doctor.save();

    res.json({ success: true, workingHours: doctor.workingHours });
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

    const { date, startTime, endTime } = req.body;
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

    const existingSlot = workingDay.slots.find(
      (s) => s.date.toDateString() === new Date(date).toDateString() && s.startTime === startTime
    );

    if (existingSlot) {
      res.status(400).json({ message: 'هذا الموعد موجود مسبقاً' });
      return;
    }

    workingDay.slots.push({
      date: new Date(date),
      startTime,
      endTime,
      isBooked: false,
      isBlocked: false,
    });

    workingDay.isAvailable = true;
    await doctor.save();

    res.status(201).json({ success: true, message: 'تم إضافة المواعيد بنجاح' });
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

    const workingDay = doctor.workingHours.find((wd) => wd.day === day);
    if (!workingDay) {
      res.status(404).json({ message: 'اليوم غير موجود' });
      return;
    }

    workingDay.slots = workingDay.slots.filter((s) => s._id?.toString() !== slotId);
    await doctor.save();

    res.json({ success: true, message: 'تم حذف الموعد بنجاح' });
  } catch (error) {
    next(error);
  }
};
