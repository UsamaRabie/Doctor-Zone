import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import User from '../models/User';
import { JWT_SECRET } from '../config/env';
import { AuthRequest, UserRole } from '../types';

export const protect = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    let token: string | undefined;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      res.status(401).json({ message: 'غير مصرح بالوصول. يرجى تسجيل الدخول' });
      return;
    }

    const decoded = jwt.verify(token, JWT_SECRET) as { id: string; role: string };

    const user = await User.findById(decoded.id);
    if (!user) {
      res.status(401).json({ message: 'المستخدم غير موجود' });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ message: 'تم حظر حسابك. يرجى التواصل مع الإدارة' });
      return;
    }

    req.user = {
      id: user._id.toString(),
      role: user.role as UserRole,
      doctorId: user.doctor ? user.doctor.toString() : undefined,
    };
    next();
  } catch (error) {
    res.status(401).json({ message: 'غير مصرح بالوصول. توكن غير صالح' });
  }
};

export const authorize = (...roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ message: 'ليس لديك صلاحية للوصول إلى هذه الصفحة' });
      return;
    }
    next();
  };
};
