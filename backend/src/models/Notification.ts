import mongoose, { Schema, Document } from 'mongoose';

export interface INotificationDocument extends Document {
  user: mongoose.Types.ObjectId;
  title: string;
  message: string;
  type: 'appointment' | 'reminder' | 'system' | 'message' | 'review';
  isRead: boolean;
  relatedId?: string;
  createdAt: Date;
}

const notificationSchema = new Schema<INotificationDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: [true, 'عنوان الإشعار مطلوب'],
    },
    message: {
      type: String,
      required: [true, 'نص الإشعار مطلوب'],
    },
    type: {
      type: String,
      enum: ['appointment', 'reminder', 'system', 'message', 'review'],
      required: true,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    relatedId: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });

export default mongoose.model<INotificationDocument>('Notification', notificationSchema);
