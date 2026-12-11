import { Request, Response, NextFunction } from 'express';
import { NODE_ENV } from '../config/env';

interface AppError extends Error {
  statusCode?: number;
  code?: number;
  keyValue?: Record<string, string>;
  errors?: Record<string, { message: string }>;
}

export const errorHandler = (err: AppError, req: Request, res: Response, next: NextFunction): void => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'خطأ في الخادم الداخلي';

  if (err.name === 'ValidationError' && err.errors) {
    statusCode = 400;
    const messages = Object.values(err.errors).map((e) => e.message);
    message = messages.join('، ');
  }

  if (err.code === 11000 && err.keyValue) {
    statusCode = 400;
    const field = Object.keys(err.keyValue)[0];
    message = `قيمة ${field} موجودة مسبقاً`;
  }

  if (err.name === 'CastError') {
    statusCode = 400;
    message = 'معرّف غير صالح';
  }

  // A rejected upload is the caller's file, not a server fault: a wrong type or
  // an oversized file has to come back as a readable 400.
  if (err.name === 'MulterError' || String(err.code) === 'LIMIT_FILE_SIZE') {
    statusCode = 400;
    message = String(err.code) === 'LIMIT_FILE_SIZE' ? 'حجم الملف أكبر من المسموح' : 'تعذر رفع الملف';
  }

  // A 500 must not hand the caller the internal message; those are logged for
  // the developer and replaced with a plain one.
  if (statusCode >= 500) {
    console.error('[error]', req.method, req.originalUrl, err);
    message = 'حدث خطأ في الخادم، يرجى المحاولة مرة أخرى';
  }

  res.status(statusCode).json({
    success: false,
    message,
    stack: NODE_ENV === 'development' ? err.stack : undefined,
  });
};

export const notFound = (req: Request, res: Response, next: NextFunction): void => {
  res.status(404).json({ message: `المسار ${req.originalUrl} غير موجود` });
};
