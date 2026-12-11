import { Response, NextFunction } from 'express';
import User from '../models/User';
import Doctor from '../models/Doctor';
import { AuthRequest } from '../types';

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const MIN_PASSWORD = 6;

// Assistants are created and managed by the doctor they work for, so every
// action here is scoped to the signed-in doctor's own account.
const requireMyDoctor = async (req: AuthRequest, res: Response) => {
  const doctor = await Doctor.findOne({ user: req.user?.id });
  if (!doctor) {
    res.status(404).json({ message: 'الطبيب غير موجود' });
    return null;
  }
  return doctor;
};

const findMyAssistant = async (doctorId: any, assistantId: string) =>
  User.findOne({ _id: assistantId, role: 'assistant', doctor: doctorId });

const publicAssistant = (user: any) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone || '',
  avatar: user.avatar || '',
  isActive: user.isActive,
  createdAt: user.createdAt,
});

export const listAssistants = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await requireMyDoctor(req, res);
    if (!doctor) return;

    const assistants = await User.find({ role: 'assistant', doctor: doctor._id }).sort({ createdAt: 1 });
    res.json({ success: true, assistants: assistants.map(publicAssistant) });
  } catch (error) {
    next(error);
  }
};

export const createAssistant = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await requireMyDoctor(req, res);
    if (!doctor) return;

    const { name, email, password, phone } = req.body;

    if (!name || String(name).trim().length < 2) {
      res.status(400).json({ message: 'اسم المساعد مطلوب' });
      return;
    }
    if (!email || !EMAIL_RE.test(String(email))) {
      res.status(400).json({ message: 'يرجى إدخال بريد إلكتروني صحيح' });
      return;
    }
    if (!password || String(password).length < MIN_PASSWORD) {
      res.status(400).json({ message: `كلمة المرور يجب أن تكون على الأقل ${MIN_PASSWORD} أحرف` });
      return;
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      res.status(400).json({ message: 'البريد الإلكتروني مسجل مسبقاً' });
      return;
    }

    const assistant = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password: String(password),
      phone: phone ? String(phone).trim() : undefined,
      role: 'assistant',
      doctor: doctor._id,
      isVerified: true,
      isActive: true,
    });

    res.status(201).json({ success: true, assistant: publicAssistant(assistant) });
  } catch (error) {
    next(error);
  }
};

export const updateAssistant = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await requireMyDoctor(req, res);
    if (!doctor) return;

    const assistant = await findMyAssistant(doctor._id, req.params.id);
    if (!assistant) {
      res.status(404).json({ message: 'المساعد غير موجود' });
      return;
    }

    const { name, phone, isActive, password } = req.body;

    if (name !== undefined) {
      if (String(name).trim().length < 2) {
        res.status(400).json({ message: 'اسم المساعد مطلوب' });
        return;
      }
      assistant.name = String(name).trim();
    }
    if (phone !== undefined) assistant.phone = String(phone).trim();
    if (isActive !== undefined) assistant.isActive = !!isActive;
    if (password) {
      if (String(password).length < MIN_PASSWORD) {
        res.status(400).json({ message: `كلمة المرور يجب أن تكون على الأقل ${MIN_PASSWORD} أحرف` });
        return;
      }
      assistant.password = String(password);
    }

    await assistant.save();
    res.json({ success: true, assistant: publicAssistant(assistant) });
  } catch (error) {
    next(error);
  }
};

export const deleteAssistant = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const doctor = await requireMyDoctor(req, res);
    if (!doctor) return;

    const assistant = await findMyAssistant(doctor._id, req.params.id);
    if (!assistant) {
      res.status(404).json({ message: 'المساعد غير موجود' });
      return;
    }

    // The account goes away entirely: any token it still holds stops working
    // on the next request because the user no longer exists.
    await User.deleteOne({ _id: assistant._id });
    res.json({ success: true, message: 'تم حذف المساعد' });
  } catch (error) {
    next(error);
  }
};
