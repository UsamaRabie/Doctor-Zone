import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Message from '../models/Message';
import Notification from '../models/Notification';
import { AuthRequest } from '../types';
import { emitNotification } from '../utils/socket';

export const sendMessage = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { receiverId, content, appointmentId } = req.body;

    const message = await Message.create({
      sender: req.user?.id,
      receiver: receiverId,
      appointment: appointmentId,
      content,
    });

    const msgNotif = await Notification.create({
      user: receiverId,
      title: 'رسالة جديدة',
      message: content.substring(0, 100),
      type: 'message',
      relatedId: message._id.toString(),
    });
    emitNotification(receiverId, msgNotif);

    const populatedMessage = await Message.findById(message._id)
      .populate('sender', 'name avatar')
      .populate('receiver', 'name avatar');

    res.status(201).json({ success: true, message: populatedMessage });
  } catch (error) {
    next(error);
  }
};

export const getConversation = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { userId } = req.params;
    const { page = '1', limit = '50' } = req.query;
    const pageNum = Number(page);
    const limitNum = Number(limit);

    const messages = await Message.find({
      $or: [
        { sender: req.user?.id, receiver: userId },
        { sender: userId, receiver: req.user?.id },
      ],
    })
      .populate('sender', 'name avatar role')
      .populate('receiver', 'name avatar role')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);

    await Message.updateMany(
      { sender: userId, receiver: req.user?.id, isRead: false },
      { $set: { isRead: true } }
    );

    const total = await Message.countDocuments({
      $or: [
        { sender: req.user?.id, receiver: userId },
        { sender: userId, receiver: req.user?.id },
      ],
    });

    res.json({
      success: true,
      messages: messages.reverse(),
      pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
    });
  } catch (error) {
    next(error);
  }
};

export const getConversations = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user?.id);

    const conversations = await Message.aggregate([
      {
        $match: {
          $or: [
            { sender: userId },
            { receiver: userId },
          ],
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: {
            $cond: [
              { $eq: ['$sender', userId] },
              '$receiver',
              '$sender',
            ],
          },
          lastMessage: { $first: '$$ROOT' },
          unreadCount: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$receiver', userId] }, { $eq: ['$isRead', false] }] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    const populatedConversations = await Message.populate(conversations, {
      path: '_id',
      select: 'name avatar role',
      model: 'User',
    });

    const doctorIds = populatedConversations.map((c: any) => {
      const u = c._id ? (typeof c._id.toObject === 'function' ? c._id.toObject() : c._id) : null;
      return u?._id?.toString();
    }).filter(Boolean);
    let doctorMap: Record<string, string> = {};
    try {
      const doctors = await mongoose.model('Doctor').find({ user: { $in: doctorIds } }).select('_id user');
      for (const doc of doctors) {
        const uid = typeof doc.user === 'object' ? (doc.user as any)._id?.toString() : doc.user.toString();
        doctorMap[uid] = doc._id.toString();
      }
    } catch (_) { /* some users may not be doctors */ }

    const result = populatedConversations.map((c: any) => {
      const user = c._id ? (typeof c._id.toObject === 'function' ? c._id.toObject() : c._id) : null;
      return {
        ...c,
        _id: user ? { ...user, doctorId: doctorMap[user._id?.toString()] || null } : null,
      };
    });

    res.json({ success: true, conversations: result });
  } catch (error) {
    next(error);
  }
};
