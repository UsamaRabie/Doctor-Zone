import './config/env';
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import http from 'http';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { JWT_SECRET, FRONTEND_URL, PORT, IS_PRODUCTION } from './config/env';
import { createRateLimiter } from './middleware/rateLimit';
import connectDB from './config/database';
import configureCloudinary from './config/cloudinary';
import { errorHandler, notFound } from './middleware/errorHandler';
import { setIO } from './utils/socket';

import authRoutes from './routes/auth';
import doctorRoutes from './routes/doctors';
import appointmentRoutes from './routes/appointments';
import reviewRoutes from './routes/reviews';
import notificationRoutes from './routes/notifications';
import messageRoutes from './routes/messages';
import adminRoutes from './routes/admin';
import patientRoutes from './routes/patients';
import telegramRoutes from './routes/telegram';
import { initializeBot } from './utils/telegramBot';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: FRONTEND_URL,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
  },
});

setIO(io);

app.use(cors({ origin: FRONTEND_URL, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(morgan(IS_PRODUCTION ? 'combined' : 'dev'));

// Login, register and Google sign-in are the only unauthenticated writes, so
// they are the ones that need a throttle.
app.use('/api/auth', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20 }));

app.use('/api/auth', authRoutes);
app.use('/api/doctors', doctorRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/patients', patientRoutes);
app.use('/api/telegram', telegramRoutes);

app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Doctors Zone API is running' });
});

app.use(notFound);
app.use(errorHandler);

// Every socket has to present the same JWT the API accepts. The room a socket
// listens in comes from that token, never from anything the client sends.
io.use((socket, next) => {
  const token = (socket.handshake.auth as { token?: string } | undefined)?.token;
  if (!token) {
    next(new Error('unauthorized'));
    return;
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { id: string };
    socket.data.userId = decoded.id;
    next();
  } catch {
    next(new Error('unauthorized'));
  }
});

io.on('connection', (socket) => {
  const userId = socket.data.userId as string;

  // The socket only ever listens on its own user's room.
  socket.join(userId);

  socket.on('join', () => {
    socket.join(userId);
  });

  socket.on('sendMessage', (data) => {
    const receiverId = typeof data?.receiverId === 'string' ? data.receiverId : '';
    if (!receiverId) return;
    io.to(receiverId).emit('newMessage', { ...data, senderId: userId, receiverId });
  });

  socket.on('typing', (data) => {
    const receiverId = typeof data?.receiverId === 'string' ? data.receiverId : '';
    if (!receiverId) return;
    io.to(receiverId).emit('typing', { userId });
  });

  socket.on('stopTyping', (data) => {
    const receiverId = typeof data?.receiverId === 'string' ? data.receiverId : '';
    if (!receiverId) return;
    io.to(receiverId).emit('stopTyping', { userId });
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

import { startReminderScheduler } from './utils/reminderScheduler';

const startServer = async () => {
  await connectDB();
  configureCloudinary();
  startReminderScheduler();
  await initializeBot();

  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
};

startServer();

export { io };
export default app;
