import mongoose, { Schema, Document } from 'mongoose';

export interface IPatientDocument extends Document {
  user: mongoose.Types.ObjectId;
  dateOfBirth?: Date;
  gender?: string;
  bloodGroup?: string;
  allergies: string[];
  medicalHistory?: string;
  favoriteDoctors: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const patientSchema = new Schema<IPatientDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    dateOfBirth: { type: Date },
    gender: {
      type: String,
      enum: ['ذكر', 'أنثى'],
    },
    bloodGroup: {
      type: String,
      enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
    },
    allergies: [{ type: String }],
    medicalHistory: { type: String },
    favoriteDoctors: [{ type: Schema.Types.ObjectId, ref: 'Doctor' }],
  },
  {
    timestamps: true,
  }
);

export default mongoose.model<IPatientDocument>('Patient', patientSchema);
