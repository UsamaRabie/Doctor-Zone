import mongoose, { Schema, Document } from 'mongoose';

export interface IAttachment {
  url: string;
  name: string;
  type: string;
}

export interface ILabResult {
  _id?: string;
  date: Date;
  name: string;
  file: IAttachment;
  notes: string;
  sharedWith: mongoose.Types.ObjectId[];
}

export interface IMedicalHistoryEntry {
  _id?: string;
  date: Date;
  diagnosis: string;
  prescription: string;
  doctor?: mongoose.Types.ObjectId;
  attachments: IAttachment[];
  sharedWith: mongoose.Types.ObjectId[];
}

export interface IChronicDisease {
  name: string;
  diagnosedDate: Date;
  notes: string;
  reminderInterval?: number; // days between reminders
  nextReminder?: Date;
}

export interface IFamilyMember {
  _id?: string;
  name: string;
  relation: 'wife' | 'husband' | 'son' | 'daughter' | 'mother' | 'father' | 'sister' | 'brother' | 'other';
  gender: 'male' | 'female';
  dateOfBirth?: Date;
  chronicDiseases: IChronicDisease[];
  medicalHistory: IMedicalHistoryEntry[];
  labResults: ILabResult[];
  allergies: string[];
  bloodGroup?: string;
}

export interface IPatientDocument extends Document {
  user: mongoose.Types.ObjectId;
  dateOfBirth?: Date;
  gender?: string;
  bloodGroup?: string;
  allergies: string[];
  chronicDiseases: IChronicDisease[];
  medicalHistory: IMedicalHistoryEntry[];
  labResults: ILabResult[];
  familyMembers: IFamilyMember[];
  favoriteDoctors: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const attachmentSchema = new Schema<IAttachment>({
  url: { type: String, required: true },
  name: { type: String, required: true },
  type: { type: String, default: 'file' },
}, { _id: false });

const medicalHistoryEntrySchema = new Schema<IMedicalHistoryEntry>({
  date: { type: Date, default: Date.now },
  diagnosis: { type: String, required: true },
  prescription: { type: String, default: '' },
  doctor: { type: Schema.Types.ObjectId, ref: 'Doctor' },
  attachments: [attachmentSchema],
  sharedWith: [{ type: Schema.Types.ObjectId, ref: 'Doctor' }],
});

const labResultSchema = new Schema<ILabResult>({
  date: { type: Date, default: Date.now },
  name: { type: String, required: true },
  file: { type: attachmentSchema, required: true },
  notes: { type: String, default: '' },
  sharedWith: [{ type: Schema.Types.ObjectId, ref: 'Doctor' }],
});

const chronicDiseaseSchema = new Schema<IChronicDisease>({
  name: { type: String, required: true },
  diagnosedDate: { type: Date, default: Date.now },
  notes: { type: String, default: '' },
  reminderInterval: { type: Number },
  nextReminder: { type: Date },
});

const familyMemberSchema = new Schema<IFamilyMember>({
  name: { type: String, required: true },
  relation: {
    type: String,
    enum: ['wife', 'husband', 'son', 'daughter', 'mother', 'father', 'sister', 'brother', 'other'],
    required: true,
  },
  gender: { type: String, enum: ['male', 'female'], required: true },
  dateOfBirth: { type: Date },
  chronicDiseases: [chronicDiseaseSchema],
  medicalHistory: [medicalHistoryEntrySchema],
  labResults: [labResultSchema],
  allergies: [{ type: String }],
  bloodGroup: {
    type: String,
    enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
  },
});

const patientSchema = new Schema<IPatientDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    dateOfBirth: { type: Date },
    gender: { type: String, enum: ['ذكر', 'أنثى'] },
    bloodGroup: { type: String, enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] },
    allergies: [{ type: String }],
    chronicDiseases: [chronicDiseaseSchema],
    medicalHistory: [medicalHistoryEntrySchema],
    labResults: [labResultSchema],
    familyMembers: [familyMemberSchema],
    favoriteDoctors: [{ type: Schema.Types.ObjectId, ref: 'Doctor' }],
  },
  { timestamps: true }
);

export default mongoose.model<IPatientDocument>('Patient', patientSchema);
