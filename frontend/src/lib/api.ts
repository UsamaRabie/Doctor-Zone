import axios from 'axios';
import toast from 'react-hot-toast';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error.response?.data?.message || 'حدث خطأ غير متوقع';
    if (error.response?.status === 401) {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.href = '/login';
      }
    }
    toast.error(message);
    return Promise.reject(error);
  }
);

export const authApi = {
  register: (data: { name: string; email: string; password: string; role: string }) =>
    api.post('/auth/register', data),
  login: (data: { email: string; password: string }) =>
    api.post('/auth/login', data),
  googleAuth: (data: { credential: string; role?: string }) =>
    api.post('/auth/google', data),
  getMe: () => api.get('/auth/me'),
  updateProfile: (data: FormData) =>
    api.put('/auth/profile', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
};

export const doctorApi = {
  getAll: (params?: Record<string, string | number>) =>
    api.get('/doctors', { params }),
  getById: (id: string) => api.get(`/doctors/${id}`),
  getMyProfile: () => api.get('/doctors/me'),
  updateProfile: (data: FormData) =>
    api.put('/doctors/profile', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
  getAppointments: (params?: Record<string, string | number>) =>
    api.get('/doctors/appointments/list', { params }),
  getStats: () => api.get('/doctors/stats/dashboard'),
  addSlot: (data: { date: string; startTime: string; endTime: string }) =>
    api.post('/doctors/slots', data),
  deleteSlot: (day: string, slotId: string) =>
    api.delete(`/doctors/slots/${day}/${slotId}`),
};

export const appointmentApi = {
  book: (data: { doctorId: string; date: string; startTime: string; endTime: string; reason?: string }) =>
    api.post('/appointments', data),
  getMyAppointments: (params?: Record<string, string | number>) =>
    api.get('/appointments/my-appointments', { params }),
  updateStatus: (id: string, data: { status: string; cancellationReason?: string }) =>
    api.put(`/appointments/${id}/status`, data),
  cancel: (id: string, reason?: string) =>
    api.put(`/appointments/${id}/cancel`, { reason }),
};

export const patientApi = {
  updateProfile: (data: Record<string, any>) =>
    api.put('/patients/profile', data),
  toggleFavorite: (doctorId: string) =>
    api.post(`/patients/favorites/${doctorId}`),
  getFavorites: () => api.get('/patients/favorites'),
};

export const reviewApi = {
  create: (data: { doctorId: string; appointmentId?: string; rating: number; comment: string }) =>
    api.post('/reviews', data),
  getDoctorReviews: (doctorId: string, params?: Record<string, string | number>) =>
    api.get(`/reviews/doctor/${doctorId}`, { params }),
  respond: (id: string, response: string) =>
    api.put(`/reviews/${id}/respond`, { response }),
  delete: (id: string) => api.delete(`/reviews/${id}`),
};

export const notificationApi = {
  getAll: (params?: Record<string, string | number>) =>
    api.get('/notifications', { params }),
  markAsRead: (id: string) => api.put(`/notifications/${id}/read`),
  markAllAsRead: () => api.put('/notifications/read-all'),
};

export const messageApi = {
  send: (data: { receiverId: string; content: string; appointmentId?: string }) =>
    api.post('/messages', data),
  getConversations: () => api.get('/messages/conversations'),
  getConversation: (userId: string, params?: Record<string, string | number>) =>
    api.get(`/messages/${userId}`, { params }),
};

export const adminApi = {
  getDashboard: () => api.get('/admin/dashboard'),
  getDoctors: (params?: Record<string, string | number>) =>
    api.get('/admin/doctors', { params }),
  verifyDoctor: (id: string) => api.put(`/admin/doctors/${id}/verify`),
  toggleUserStatus: (id: string) => api.put(`/admin/users/${id}/toggle-status`),
  getPatients: (params?: Record<string, string | number>) =>
    api.get('/admin/patients', { params }),
  getAllReviews: (params?: Record<string, string | number>) =>
    api.get('/admin/reviews', { params }),
  getAllUsers: (params?: Record<string, string | number>) =>
    api.get('/admin/users', { params }),
  getAnalytics: () => api.get('/admin/analytics'),
};

export default api;
