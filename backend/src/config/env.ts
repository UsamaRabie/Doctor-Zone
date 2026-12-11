import dotenv from 'dotenv';

dotenv.config();

// Slots, queues and reminders are all built from local dates, so the process
// has to run on the clinic's clock even when the host defaults to UTC.
if (!process.env.TZ) {
  process.env.TZ = 'Africa/Cairo';
}

const REQUIRED = ['MONGODB_URI', 'JWT_SECRET'];

const missing = REQUIRED.filter((key) => !process.env[key] || String(process.env[key]).trim() === '');

if (missing.length > 0) {
  throw new Error(
    `Missing required environment variables: ${missing.join(', ')}. ` +
      'Copy backend/.env.example to backend/.env and fill in the values.'
  );
}

export const JWT_SECRET: string = process.env.JWT_SECRET as string;
export const JWT_EXPIRE: string = process.env.JWT_EXPIRE || '30d';
// An unset NODE_ENV must never mean "development": a deployment that forgets to
// set it would start returning stack traces with internal paths to clients. Local
// work opts into development explicitly, and backend/.env.example does that.
export const NODE_ENV: string = process.env.NODE_ENV || 'production';
export const IS_PRODUCTION: boolean = NODE_ENV === 'production';
export const FRONTEND_URL: string = process.env.FRONTEND_URL || 'http://localhost:3000';
export const PORT: number = Number(process.env.PORT) || 5000;
