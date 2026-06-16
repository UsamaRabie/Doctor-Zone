import mongoose, { Schema, Document } from 'mongoose';

export interface IAppointmentDocument extends Document {
  doctor: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  date: Date;
  startTime: string;
  endTime: string;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  reason?: string;
  notes?: string;
  isPaid: boolean;
  amount: number;
  cancelledBy?: string;
  cancellationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const appointmentSchema = new Schema<IAppointmentDocument>(
  {
    doctor: {
      type: Schema.Types.ObjectId,
      ref: 'Doctor',
      required: true,
    },
    patient: {
      type: Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },
    date: { type: Date, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'completed', 'cancelled'],
      default: 'pending',
    },
    reason: { type: String, maxlength: 500 },
    notes: { type: String, maxlength: 500 },
    isPaid: { type: Boolean, default: false },
    amount: { type: Number, required: true },
    cancelledBy: { type: String },
    cancellationReason: { type: String },
  },
  {
    timestamps: true,
  }
);

appointmentSchema.index({ doctor: 1, date: 1 });
appointmentSchema.index({ patient: 1, date: 1 });
appointmentSchema.index({ status: 1 });

export default mongoose.model<IAppointmentDocument>('Appointment', appointmentSchema);
