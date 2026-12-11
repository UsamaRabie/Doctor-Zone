import mongoose, { Schema, Document } from 'mongoose';

export interface ITimeSlot {
  _id?: string;
  date: Date;
  startTime: string;
  endTime: string;
  isBooked: boolean;
  isBlocked: boolean;
}

export interface IWorkingDay {
  day: string;
  isAvailable: boolean;
  startTime: string;
  endTime: string;
  slots: ITimeSlot[];
  blockedSlots?: string[];
}

export interface IDoctorDocument extends Document {
  user: mongoose.Types.ObjectId;
  specialty: string;
  gender: 'male' | 'female';
  qualifications: string[];
  certifications: string[];
  experience: number;
  bio: string;
  clinicLocation: string;
  consultationFee: number;
  slotDuration: number;
  workingHours: IWorkingDay[];
  isApproved: boolean;
  rating: number;
  totalReviews: number;
  totalPatients: number;
  totalAppointments: number;
  totalEarnings: number;
  slotsSyncedOn?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const timeSlotSchema = new Schema<ITimeSlot>({
  date: { type: Date, required: true },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  isBooked: { type: Boolean, default: false },
  isBlocked: { type: Boolean, default: false },
});

const workingDaySchema = new Schema<IWorkingDay>({
  day: { type: String, required: true },
  isAvailable: { type: Boolean, default: false },
  startTime: { type: String, default: '09:00' },
  endTime: { type: String, default: '17:00' },
  slots: [timeSlotSchema],
  blockedSlots: { type: [String], default: [] },
});

const doctorSchema = new Schema<IDoctorDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    specialty: {
      type: String,
      trim: true,
      default: '',
    },
    gender: {
      type: String,
      enum: ['male', 'female'],
      default: 'male',
    },
    qualifications: [{ type: String, trim: true }],
    certifications: [{ type: String, trim: true }],
    experience: {
      type: Number,
      default: 0,
      min: [0, 'سنوات الخبرة يجب أن تكون 0 أو أكثر'],
    },
    bio: {
      type: String,
      maxlength: [2000, 'السيرة الذاتية يجب أن لا تتجاوز 2000 حرف'],
      default: '',
    },
    clinicLocation: {
      type: String,
      default: '',
    },
    consultationFee: {
      type: Number,
      default: 0,
      min: [0, 'رسوم الاستشارة يجب أن تكون 0 أو أكثر'],
    },
    slotDuration: {
      type: Number,
      default: 30,
      min: [10, 'مدة الكشف يجب أن تكون 10 دقائق على الأقل'],
      max: [120, 'مدة الكشف يجب أن لا تتجاوز 120 دقيقة'],
    },
    workingHours: [workingDaySchema],
    isApproved: {
      type: Boolean,
      default: false,
    },
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    totalReviews: { type: Number, default: 0 },
    totalPatients: { type: Number, default: 0 },
    totalAppointments: { type: Number, default: 0 },
    totalEarnings: { type: Number, default: 0 },
    slotsSyncedOn: { type: Date },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

doctorSchema.virtual('reviews', {
  ref: 'Review',
  localField: '_id',
  foreignField: 'doctor',
});

doctorSchema.set('toObject', { virtuals: true });
doctorSchema.set('toJSON', { virtuals: true });

doctorSchema.index({ specialty: 1, 'clinicLocation': 1 });
doctorSchema.index({ rating: -1 });
doctorSchema.index({ consultationFee: 1 });

export default mongoose.model<IDoctorDocument>('Doctor', doctorSchema);
