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

// Public sign-up can only create these two roles. Admin accounts come from the
// seed script or from an existing admin, never from this endpoint.
const SELF_SIGNUP_ROLES = ['patient', 'doctor'];

export const register = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { name, email, password, role } = req.body;

    const requestedRole = typeof role === 'string' && role ? role : 'patient';
    if (!SELF_SIGNUP_ROLES.includes(requestedRole)) {
      res.status(400).json({ message: 'نوع الحساب غير مسموح' });
      return;
    }

    if (!password || String(password).length < 6) {
      res.status(400).json({ message: 'كلمة المرور يجب أن تكون على الأقل 6 أحرف' });
      return;
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      res.status(400).json({ message: 'البريد الإلكتروني مسجل مسبقاً' });
      return;
    }

    const user = await User.create({ name, email, password, role: requestedRole });

    if (user.role === 'patient') {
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

    // An assistant signs in to work on one doctor's account, so that doctor has
    // to exist and be approved before the assistant can get in.
    if (user.role === 'assistant') {
      if (!user.doctor) {
        res.status(403).json({ message: 'هذا الحساب غير مرتبط بطبيب. يرجى التواصل مع الطبيب' });
        return;
      }
      const doctor = await Doctor.findById(user.doctor);
      if (!doctor || !doctor.isApproved) {
        res.status(403).json({ message: 'حساب الطبيب الذي تعمل معه قيد المراجعة' });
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
        doctor: user.doctor,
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

    if (!payload.email_verified) {
      res.status(400).json({ message: 'بريد Google غير موثّق' });
      return;
    }

    let user = await User.findOne({ email: payload.email }).select('+password');

    if (user) {
      if (!user.isActive) {
        res.status(403).json({ message: 'تم تعطيل الحساب. يرجى التواصل مع الإدارة' });
        return;
      }

      // A Google sign-in may only enter an account that Google already owns.
      // If the account was created with an email and password, Google cannot be
      // used to enter it, otherwise whoever registered that address first would
      // end up sharing the account with its real owner.
      if (user.googleId && user.googleId !== payload.sub) {
        res.status(403).json({ message: 'هذا البريد مرتبط بحساب Google آخر' });
        return;
      }
      if (!user.googleId) {
        if (user.password) {
          res.status(403).json({ message: 'هذا البريد مسجل بكلمة مرور. يرجى تسجيل الدخول بكلمة المرور' });
          return;
        }
        user.googleId = payload.sub;
        await user.save();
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
      const requestedRole = typeof role === 'string' && role ? role : 'patient';
      if (!SELF_SIGNUP_ROLES.includes(requestedRole)) {
        res.status(400).json({ message: 'نوع الحساب غير مسموح' });
        return;
      }

      user = await User.create({
        name: payload.name || 'مستخدم جديد',
        email: payload.email,
        avatar: payload.picture,
        googleId: payload.sub,
        isVerified: true,
        role: requestedRole,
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
    } else if (user.role === 'assistant') {
      // An assistant only gets the parts of the doctor's profile the screens
      // need, never earnings, reviews or the full document.
      profile = user.doctor
        ? await Doctor.findById(user.doctor)
            .select('user specialty clinicLocation consultationFee slotDuration isApproved')
            .populate('user', 'name email avatar')
        : null;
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
    // `password` is select:false, so the current-password check needs it asked for
    // explicitly; without this every change was refused as a wrong password.
    const user = await User.findById(req.user?.id).select('+password');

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
      // The same rule the form applies, so a short password is a clear refusal
      // and not a validation error from the model.
      if (String(newPassword).length < 6) {
        res.status(400).json({ message: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل' });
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
