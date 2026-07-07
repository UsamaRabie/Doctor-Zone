import mongoose, { Schema, Document } from 'mongoose';

export interface ISystemSettings extends Document {
  whatsappNumber: string;
  whatsappBusinessId?: string;
  whatsappToken?: string;
  updatedBy?: mongoose.Types.ObjectId;
  updatedAt: Date;
}

const systemSettingsSchema = new Schema<ISystemSettings>({
  whatsappNumber: {
    type: String,
    default: '201095673814',
    required: true,
  },
  whatsappBusinessId: { type: String },
  whatsappToken: { type: String },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  updatedAt: { type: Date, default: Date.now },
});

export default mongoose.model<ISystemSettings>('SystemSettings', systemSettingsSchema);
