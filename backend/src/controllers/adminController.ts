import { Response, NextFunction } from 'express';
import User from '../models/User';
import Doctor from '../models/Doctor';
import Patient from '../models/Patient';
import Appointment from '../models/Appointment';
import Review from '../models/Review';
import SystemSettings from '../models/SystemSettings';
import { AuthRequest } from '../types';
import { invalidateCache } from '../utils/whatsapp';

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The WhatsApp token is a secret: it is accepted on write but never sent back.
const maskSettings = (settings: any) => {
  const plain = typeof settings.toObject === 'function' ? settings.toObject() : { ...settings };
  const whatsappTokenSet = !!plain.whatsappToken;
  delete plain.whatsappToken;
  return { ...plain, whatsappTokenSet };
};

export const getDashboardStats = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    // Dates are stored at local midnight, which is the previous evening in UTC,
    // so a booking on the 1st would land in the previous month's bar. Group in
    // the server's own timezone, the same one the rest of the dashboard uses.
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const [
      totalUsers,
      totalDoctors,
      totalPatients,
      totalAppointments,
      totalRevenue,
      pendingDoctors,
      monthlyAppointments,
      recentAppointments,
    ] = await Promise.all([
      User.countDocuments(),
      Doctor.countDocuments(),
      Patient.countDocuments(),
      Appointment.countDocuments(),
      Appointment.aggregate([
        { $match: { status: 'completed' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      Doctor.countDocuments({ isApproved: false }),
      Appointment.aggregate([
        {
          $group: {
            _id: { $month: { date: '$date', timezone } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Appointment.find()
        .populate({
          path: 'doctor',
          populate: { path: 'user', select: 'name' },
        })
        .populate({
          path: 'patient',
          populate: { path: 'user', select: 'name' },
        })
        .sort({ createdAt: -1 })
        .limit(10),
    ]);

    const popularSpecialties = await Doctor.aggregate([
      { $group: { _id: '$specialty', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]);

    res.json({
      success: true,
      stats: {
        totalUsers,
        totalDoctors,
        totalPatients,
        totalAppointments,
        totalRevenue: totalRevenue[0]?.total || 0,
        pendingDoctors,
        monthlyAppointments,
        popularSpecialties,
        recentAppointments,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const manageDoctors = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '20', status } = req.query;
    const query: any = {};
    if (status === 'pending') query.isApproved = false;
    else if (status === 'approved') query.isApproved = true;

    const pageNum = Math.max(Number(page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(limit) || 20, 1), 100);

    const doctors = await Doctor.find(query)
      .populate('user', 'name email avatar phone isActive createdAt')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const total = await Doctor.countDocuments(query);

    res.json({
      success: true,
      doctors,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const verifyDoctor = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await Doctor.findById(req.params.id);
    if (!doctor) {
      res.status(404).json({ message: 'الطبيب غير موجود' });
      return;
    }

    doctor.isApproved = !doctor.isApproved;
    await doctor.save();

    res.json({ success: true, message: `تم ${doctor.isApproved ? 'اعتماد' : 'إلغاء اعتماد'} الطبيب بنجاح` });
  } catch (error) {
    next(error);
  }
};

export const toggleUserStatus = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    if (user.role === 'admin') {
      res.status(403).json({ message: 'لا يمكن تعطيل حساب المشرف' });
      return;
    }

    user.isActive = !user.isActive;
    await user.save();

    res.json({
      success: true,
      message: `تم ${user.isActive ? 'تفعيل' : 'تعطيل'} الحساب بنجاح`,
    });
  } catch (error) {
    next(error);
  }
};

export const getPatients = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '20' } = req.query;
    const pageNum = Math.max(Number(page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(limit) || 20, 1), 100);

    const patients = await Patient.find()
      .populate('user', 'name email avatar phone isActive createdAt')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const total = await Patient.countDocuments();

    res.json({
      success: true,
      patients,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const getAllReviews = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '50' } = req.query;
    const pageNum = Math.max(Number(page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(limit) || 50, 1), 100);

    const reviews = await Review.find()
      .populate({ path: 'patient', populate: { path: 'user', select: 'name avatar' } })
      .populate({ path: 'doctor', populate: { path: 'user', select: 'name email' } })
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const total = await Review.countDocuments();

    res.json({
      success: true,
      reviews,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const getAllUsers = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { page = '1', limit = '50', role, search } = req.query;
    const pageNum = Math.max(Number(page) || 1, 1);
    const limitNum = Math.min(Math.max(Number(limit) || 50, 1), 100);
    const query: any = {};
    if (role) query.role = role;
    if (search) query.name = { $regex: escapeRegex(String(search)), $options: 'i' };

    const users = await User.find(query)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    const total = await User.countDocuments(query);

    res.json({
      success: true,
      users,
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const getAdminAnalytics = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const [appointmentStats, doctorStats, userStats, specialtyStats] = await Promise.all([
      Appointment.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            revenue: { $sum: '$amount' },
          },
        },
      ]),
      Doctor.aggregate([
        {
          $group: {
            _id: '$specialty',
            count: { $sum: 1 },
            avgRating: { $avg: '$rating' },
            avgFee: { $avg: '$consultationFee' },
          },
        },
        { $sort: { count: -1 } },
      ]),
      User.aggregate([
        {
          $group: {
            _id: { $month: { date: '$createdAt', timezone } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      // Bookings per specialty, the number the analytics chart draws. Counting
      // doctors instead gave one per specialty (each seeded doctor has their own),
      // so every bar came out the same length.
      Appointment.aggregate([
        { $match: { status: { $ne: 'cancelled' } } },
        { $group: { _id: '$doctor', count: { $sum: 1 } } },
        { $lookup: { from: 'doctors', localField: '_id', foreignField: '_id', as: 'doctor' } },
        { $unwind: '$doctor' },
        { $group: { _id: '$doctor.specialty', count: { $sum: '$count' } } },
        { $sort: { count: -1 } },
      ]),
    ]);

    res.json({
      success: true,
      analytics: { appointmentStats, doctorStats, userStats, specialtyStats },
    });
  } catch (error) {
    next(error);
  }
};

export const getSystemSettings = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    let settings = await SystemSettings.findOne().sort({ updatedAt: -1 });
    if (!settings) {
      settings = await SystemSettings.create({ whatsappNumber: '201095673814' });
    }
    res.json({ success: true, settings: maskSettings(settings) });
  } catch (error) {
    next(error);
  }
};

export const updateSystemSettings = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { whatsappNumber, whatsappBusinessId, whatsappToken } = req.body;
    let settings = await SystemSettings.findOne().sort({ updatedAt: -1 });
    if (!settings) {
      settings = new SystemSettings();
    }
    if (whatsappNumber !== undefined) settings.whatsappNumber = whatsappNumber;
    if (whatsappBusinessId !== undefined) settings.whatsappBusinessId = whatsappBusinessId;
    // An empty value means "leave the stored token alone"; the form never
    // receives the current token back, so it cannot round-trip it.
    if (typeof whatsappToken === 'string' && whatsappToken.trim() !== '') settings.whatsappToken = whatsappToken;
    settings.updatedBy = req.user?.id as any;
    settings.updatedAt = new Date();
    await settings.save();

    invalidateCache();

    res.json({ success: true, message: 'تم تحديث الإعدادات بنجاح', settings: maskSettings(settings) });
  } catch (error) {
    next(error);
  }
};
