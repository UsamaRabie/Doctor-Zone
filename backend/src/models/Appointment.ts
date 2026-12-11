import mongoose, { Schema, Document } from 'mongoose';

export interface IAppointmentDocument extends Document {
  doctor: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  familyMemberId?: string;
  familyMemberName?: string;
  familyMemberRelation?: string;
  date: Date;
  startTime: string;
  endTime: string;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  reason?: string;
  notes?: string;
  treatment?: string;
  queueNumber?: number;
  isPaid: boolean;
  amount: number;
  cancelledBy?: string;
  cancellationReason?: string;
  reminded24h: boolean;
  reminded2h: boolean;
  reminded1h: boolean;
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
    familyMemberId: { type: String },
    familyMemberName: { type: String },
    familyMemberRelation: { type: String },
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
    treatment: { type: String, maxlength: 5000 },
    queueNumber: { type: Number },
    isPaid: { type: Boolean, default: false },
    amount: { type: Number, required: true },
    cancelledBy: { type: String },
    cancellationReason: { type: String },
    reminded24h: { type: Boolean, default: false },
    reminded2h: { type: Boolean, default: false },
    reminded1h: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  }
);

appointmentSchema.index({ doctor: 1, date: 1 });
appointmentSchema.index({ patient: 1, date: 1 });
appointmentSchema.index({ status: 1 });

// One live booking per doctor per date per start time. Cancelled bookings are
// left out so a freed slot can be booked again. This is the only thing that
// actually closes the double-booking race; the check in the controller is just
// the friendly fast path.
appointmentSchema.index(
  { doctor: 1, date: 1, startTime: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['pending', 'confirmed', 'completed'] } },
  }
);

export default mongoose.model<IAppointmentDocument>('Appointment', appointmentSchema);
