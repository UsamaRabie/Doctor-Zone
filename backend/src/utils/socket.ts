import { Server as SocketServer } from 'socket.io';

let io: SocketServer;

export const setIO = (instance: SocketServer) => { io = instance; };

export const getIO = (): SocketServer => {
  if (!io) throw new Error('Socket.io not initialized');
  return io;
};

export const emitNotification = (userId: string, notification: any) => {
  try {
    getIO().to(userId).emit('newNotification', notification);
  } catch { /* socket not ready */ }
};
