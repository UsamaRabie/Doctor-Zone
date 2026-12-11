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
  createdAt: string;
  updatedAt: string;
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
  slotDuration: number;
  gender?: 'male' | 'female';
  workingHours: IWorkingDay[];
  isApproved: boolean;
  rating: number;
  totalReviews: number;
  totalPatients: number;
  totalAppointments: number;
  totalEarnings: number;
}

export interface IWorkingDay {
  day: string;
  isAvailable: boolean;
  startTime: string;
  endTime: string;
  slots: ITimeSlot[];
  blockedSlots?: string[];
}

export interface ITimeSlot {
  _id?: string;
  date: string;
  startTime: string;
  endTime: string;
  isBooked: boolean;
  isBlocked: boolean;
}

export interface IPatient {
  _id: string;
  user: IUser | string;
  dateOfBirth?: string;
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
  date: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason?: string;
  notes?: string;
  treatment?: string;
  queueNumber?: number;
  familyMemberId?: string;
  familyMemberName?: string;
  familyMemberRelation?: string;
  isPaid: boolean;
  amount: number;
  cancelledBy?: string;
  cancellationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IReview {
  _id: string;
  doctor: IDoctor | string;
  patient: IPatient | string;
  appointment: IAppointment | string;
  familyMemberName?: string;
  familyMemberRelation?: string;
  rating: number;
  comment: string;
  doctorResponse?: string;
  createdAt: string;
  updatedAt: string;
}

export interface INotification {
  _id: string;
  user: IUser | string;
  title: string;
  message: string;
  type: 'appointment' | 'reminder' | 'system' | 'message' | 'review';
  isRead: boolean;
  relatedId?: string;
  createdAt: string;
}

export interface IMessage {
  _id: string;
  sender: IUser | string;
  receiver: IUser | string;
  appointment?: IAppointment | string;
  content: string;
  isRead: boolean;
  createdAt: string;
}

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  token?: string;
  user?: IUser;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

export interface DoctorStats {
  totalAppointments: number;
  completedAppointments: number;
  pendingAppointments: number;
  confirmedAppointments: number;
  cancelledAppointments: number;
  totalPatients: number;
  totalRevenue: number;
  todayAppointments: number;
  thisMonth: {
    completed: number;
    revenue: number;
    revenueGrowth: number;
    newPatients: number;
    returningPatients: number;
    totalPatients: number;
  };
  monthlyAppointments: {
    _id: number;
    count: number;
    revenue: number;
  }[];
}

export interface AdminStats {
  totalUsers: number;
  totalDoctors: number;
  totalPatients: number;
  totalAppointments: number;
  totalRevenue: number;
  pendingDoctors: number;
  monthlyAppointments: { _id: number; count: number }[];
  popularSpecialties: { _id: string; count: number }[];
  recentAppointments: IAppointment[];
}
