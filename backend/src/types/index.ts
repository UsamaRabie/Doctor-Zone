import { Request } from 'express';

export enum UserRole {
  PATIENT = 'patient',
  DOCTOR = 'doctor',
  ADMIN = 'admin',
  ASSISTANT = 'assistant',
}

export enum AppointmentStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

export interface IUser {
  _id: string;
  name: string;
  email: string;
  password?: string;
  role: UserRole;
  doctor?: string;
  googleId?: string;
  avatar?: string;
  phone?: string;
  isActive: boolean;
  isVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IDoctor {
  _id: string;
  user: IUser | string;
  specialty: string;
  qualifications: string[];
  certifications: string[];
  experience: number;
  bio: string;
  clinicLocation: string;
  consultationFee: number;
  workingHours: IWorkingDay[];
  isApproved: boolean;
  rating: number;
  totalReviews: number;
  totalPatients: number;
  totalAppointments: number;
}

export interface IWorkingDay {
  day: string;
  isAvailable: boolean;
  startTime: string;
  endTime: string;
  slots: ITimeSlot[];
}

export interface ITimeSlot {
  _id?: string;
  date: Date;
  startTime: string;
  endTime: string;
  isBooked: boolean;
  isBlocked: boolean;
}

export interface IPatient {
  _id: string;
  user: IUser | string;
  dateOfBirth?: Date;
  gender?: string;
  bloodGroup?: string;
  allergies?: string[];
  medicalHistory?: string;
  favoriteDoctors: string[];
}

export interface IAppointment {
  _id: string;
  doctor: IDoctor | string;
  patient: IPatient | string;
  date: Date;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason?: string;
  notes?: string;
  isPaid: boolean;
  amount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface IReview {
  _id: string;
  doctor: IDoctor | string;
  patient: IPatient | string;
  appointment: IAppointment | string;
  rating: number;
  comment: string;
  doctorResponse?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface INotification {
  _id: string;
  user: IUser | string;
  title: string;
  message: string;
  type: 'appointment' | 'reminder' | 'system' | 'message';
  isRead: boolean;
  relatedId?: string;
}

export interface IMessage {
  _id: string;
  sender: IUser | string;
  receiver: IUser | string;
  appointment?: IAppointment | string;
  content: string;
  isRead: boolean;
  createdAt: Date;
}

export interface AuthRequest extends Request {
  user?: {
    id: string;
    role: UserRole;
    // The doctor an assistant works for. Filled in by `protect`.
    doctorId?: string;
  };
}
