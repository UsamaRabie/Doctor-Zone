'use client';

import { io, Socket } from 'socket.io-client';

const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://localhost:5000';

let socket: Socket | null = null;

export const getSocket = (): Socket | null => socket;

export const connectSocket = (userId: string): Socket => {
  if (socket?.connected) return socket;
  // The server authenticates the handshake with the same JWT the API uses and
  // binds the socket to that user, so the token travels with the connection.
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') || '' : '';
  socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'] });
  socket.on('connect', () => {
    socket?.emit('join', userId);
  });
  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};