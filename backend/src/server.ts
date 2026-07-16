import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import http from 'http';
import { Server } from 'socket.io';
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

dotenv.config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
  },
});

setIO(io);

app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:3000', credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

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

io.on('connection', (socket) => {
  console.log('New client connected:', socket.id);

  socket.on('join', (userId: string) => {
    socket.join(userId);
    console.log(`User ${userId} joined room`);
  });

  socket.on('sendMessage', (data) => {
    io.to(data.receiverId).emit('newMessage', data);
  });

  socket.on('typing', (data: { receiverId: string; senderId: string }) => {
    io.to(data.receiverId).emit('typing', { userId: data.senderId });
  });

  socket.on('stopTyping', (data: { receiverId: string; senderId: string }) => {
    io.to(data.receiverId).emit('stopTyping', { userId: data.senderId });
  });

  socket.on('notification', (data) => {
    io.to(data.userId).emit('newNotification', data);
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 5000;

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
