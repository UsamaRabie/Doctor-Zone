import { Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/User';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import { OAuth2Client } from 'google-auth-library';
import generateToken from '../utils/generateToken';
import { AuthRequest } from '../types';

function generateDefaultWorkingHours() {
  const dayNames = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday'];
  const dayIndexMap: Record<string, number> = { saturday: 6, sunday: 0, monday: 1, tuesday: 2, wednesday: 3 };
  const today = new Date();
  const duration = 30;
  return dayNames.map((day) => {
    const targetDay = dayIndexMap[day];
    const slots: { date: Date; startTime: string; endTime: string; isBooked: boolean; isBlocked: boolean }[] = [];
    for (let d = 0; d < 60; d++) {
      const date = new Date(today);
      date.setDate(date.getDate() + d);
      if (date.getDay() === targetDay) {
        for (let m = 9 * 60; m + duration <= 17 * 60; m += duration) {
          const h = Math.floor(m / 60);
          const min = m % 60;
          slots.push({
            date: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
            startTime: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
            endTime: `${String(Math.floor((m + duration) / 60)).padStart(2, '0')}:${String((m + duration) % 60).padStart(2, '0')}`,
            isBooked: false,
            isBlocked: false,
          });
        }
      }
    }
    return { day, isAvailable: true, startTime: '09:00', endTime: '17:00', slots };
  });
}

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET || undefined,
);

export const register = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { name, email, password, role } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      res.status(400).json({ message: 'البريد الإلكتروني مسجل مسبقاً' });
      return;
    }

    const user = await User.create({ name, email, password, role });

    if (role === 'patient') {
      await Patient.create({ user: user._id });
    } else if (role === 'doctor') {
      await Doctor.create({ user: user._id, workingHours: generateDefaultWorkingHours() });
    }

    const token = generateToken(user._id.toString(), user.role);

    res.status(201).json({
      success: true,
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const login = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      res.status(401).json({ message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
      return;
    }

    if (!user.password || !(await user.comparePassword(password))) {
      res.status(401).json({ message: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
      return;
    }

    if (!user.isActive) {
      res.status(403).json({ message: 'تم تعطيل الحساب. يرجى التواصل مع الإدارة' });
      return;
    }

    if (user.role === 'doctor') {
      const doctor = await Doctor.findOne({ user: user._id });
      if (!doctor || !doctor.isApproved) {
        res.status(403).json({ message: 'حسابك قيد المراجعة من الإدارة. سيتم إعلامك عند الاعتماد' });
        return;
      }
    }

    const token = generateToken(user._id.toString(), user.role);

    res.json({
      success: true,
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const googleAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { credential, role } = req.body;

    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      res.status(400).json({ message: 'فشل التحقق من Google' });
      return;
    }

    let user = await User.findOne({ email: payload.email });

    if (user) {
      if (!user.isActive) {
        res.status(403).json({ message: 'تم تعطيل الحساب. يرجى التواصل مع الإدارة' });
        return;
      }
      if (role && user.role !== role) {
        const roleLabel = role === 'doctor' ? 'طبيب' : 'مريض';
        res.status(403).json({ message: `لا يوجد حساب ${roleLabel} لهذا البريد الإلكتروني. لديك حساب ${user.role === 'doctor' ? 'طبيب' : 'مريض'} بهذا البريد.` });
        return;
      }
      if (user.role === 'doctor') {
        const doctor = await Doctor.findOne({ user: user._id });
        if (!doctor || !doctor.isApproved) {
          res.status(403).json({ message: 'حسابك قيد المراجعة من الإدارة. سيتم إعلامك عند الاعتماد' });
          return;
        }
      }
    } else {
      user = await User.create({
        name: payload.name || 'مستخدم جديد',
        email: payload.email,
        avatar: payload.picture,
        googleId: payload.sub,
        isVerified: true,
        role: role || 'patient',
      });

      if (user.role === 'patient') {
        await Patient.create({ user: user._id });
      } else if (user.role === 'doctor') {
        await Doctor.create({ user: user._id, workingHours: generateDefaultWorkingHours() });
      }
    }

    const token = generateToken(user._id.toString(), user.role);

    res.json({
      success: true,
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getMe = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = await User.findById(req.user?.id);
    if (!user) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    let profile = null;
    if (user.role === 'doctor') {
      profile = await Doctor.findOne({ user: user._id }).populate('user', '-password');
    } else if (user.role === 'patient') {
      profile = await Patient.findOne({ user: user._id }).populate('user', '-password');
    }

    res.json({
      success: true,
      user,
      profile,
    });
  } catch (error) {
    next(error);
  }
};

export const updateProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { name, phone, currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user?.id);

    if (!user) {
      res.status(404).json({ message: 'المستخدم غير موجود' });
      return;
    }

    if (name) user.name = name;
    if (phone) user.phone = phone;
    if (req.file) user.avatar = (req.file as any).path;

    if (currentPassword && newPassword) {
      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        res.status(400).json({ message: 'كلمة المرور الحالية غير صحيحة' });
        return;
      }
      user.password = newPassword;
    }

    await user.save();

    res.json({ success: true, user });
  } catch (error) {
    next(error);
  }
};
