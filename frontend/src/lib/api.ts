import axios from 'axios';
import toast from 'react-hot-toast';
import { emitAuthExpired } from '@/lib/authEvents';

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
        // A visitor who is not signed in stays on the public pages; only an
        // expired session is sent back to the login screen. Clearing storage is
        // not enough: the store still held the user, so the login page bounced
        // straight back to the dashboard and the screen spun forever. Clearing
        // both is what actually ends the session, which matters most when a
        // doctor removes an assistant and their access has to die at once.
        const hadToken = !!localStorage.getItem('token');
        emitAuthExpired();
        if (hadToken) window.location.href = '/login';
      }
    }
    // One id per message: the same failure raised by several requests, or by a
    // request and the caller's own catch, shows as one toast instead of four.
    toast.error(message, { id: `api-error-${message}` });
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
  smartSearch: (q: string) =>
    api.get('/doctors/smart-search', { params: { q } }),
  getById: (id: string) => api.get(`/doctors/${id}`),
  getMyProfile: () => api.get('/doctors/me'),
  toggleWorkingDay: (day: string) => api.put(`/doctors/working-hours/${day}/toggle`),
  updateProfile: (data: FormData) =>
    api.put('/doctors/profile', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
  getAppointments: (params?: Record<string, string | number>) =>
    api.get('/doctors/appointments/list', { params }),
  getPatients: (params?: Record<string, string | number>) =>
    api.get('/doctors/patients', { params }),
  getPublicStats: () => api.get('/doctors/public-stats'),
  getStats: () => api.get('/doctors/stats/dashboard'),
  getWeeklyView: () => api.get('/doctors/weekly-view'),
  addSlot: (data: { date: string; startTime: string; endTime: string; duration?: number }) =>
    api.post('/doctors/slots', data),
  deleteSlot: (day: string, slotId: string) =>
    api.delete(`/doctors/slots/${day}/${slotId}`),
  getDeletedSlots: () => api.get('/doctors/slots/deleted'),
  restoreSlot: (data: { day: string; date: string; startTime: string }) =>
    api.post('/doctors/slots/restore', data),
  getAssistants: () => api.get('/doctors/assistants'),
  addAssistant: (data: { name: string; email: string; password: string; phone?: string }) =>
    api.post('/doctors/assistants', data),
  updateAssistant: (id: string, data: { name?: string; phone?: string; isActive?: boolean; password?: string }) =>
    api.put(`/doctors/assistants/${id}`, data),
  deleteAssistant: (id: string) => api.delete(`/doctors/assistants/${id}`),
  saveWorkingDays: (data: { days: { day: string; startTime: string; endTime: string; isAvailable: boolean }[]; slotDuration: number }) =>
    api.put('/doctors/working-days', data),
};

export const appointmentApi = {
  book: (data: { doctorId: string; date: string; startTime: string; endTime: string; reason?: string; familyMemberId?: string; familyMemberName?: string; familyMemberRelation?: string }) =>
    api.post('/appointments', data),
  getMyAppointments: (params?: Record<string, string | number>) =>
    api.get('/appointments/my-appointments', { params }),
  updateStatus: (id: string, data: { status: string; cancellationReason?: string }) =>
    api.put(`/appointments/${id}/status`, data),
  cancel: (id: string, reason?: string) =>
    api.put(`/appointments/${id}/cancel`, { reason }),
  reschedule: (id: string, data: { date: string; startTime: string }) =>
    api.put(`/appointments/${id}/reschedule`, data),
  addTreatment: (id: string, data: { treatment: string; markCompleted?: boolean }) =>
    api.put(`/appointments/${id}/treatment`, data),
  getQueueInfo: (doctorId: string) =>
    api.get(`/appointments/queue/${doctorId}`),
  getPendingReviews: () =>
    api.get('/appointments/pending-reviews'),
};

export const patientApi = {
  updateProfile: (data: Record<string, any>) =>
    api.put('/patients/profile', data),
  toggleFavorite: (doctorId: string) =>
    api.post(`/patients/favorites/${doctorId}`),
  getFavorites: () => api.get('/patients/favorites'),
  getFamilyMembers: () => api.get('/patients/family'),
  addFamilyMember: (data: any) => api.post('/patients/family', data),
  updateFamilyMember: (id: string, data: any) => api.put(`/patients/family/${id}`, data),
  deleteFamilyMember: (id: string) => api.delete(`/patients/family/${id}`),
  getMedicalHistory: (params?: string) => api.get(`/patients/medical-history${params || ''}`),
  addMedicalHistory: (data: any) => api.post('/patients/medical-history', data),
  getLabResults: (params?: string) => api.get(`/patients/lab-results${params || ''}`),
  addLabResult: (data: any) => api.post('/patients/lab-results', data),
  uploadLabFile: (data: FormData) => api.post('/patients/lab-results/upload', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
  deleteLabResult: (id: string, params?: string) => api.delete(`/patients/lab-results/${id}${params || ''}`),
  getChronicDiseases: (params?: string) => api.get(`/patients/chronic-diseases${params || ''}`),
  addChronicDisease: (data: any) => api.post('/patients/chronic-diseases', data),
  getPatientFullHistory: (patientId: string, params?: Record<string, string>) => api.get(`/patients/${patientId}/full-history`, { params }),
  getMyTreatments: (params?: string) => api.get(`/patients/treatments${params || ''}`),
};

export const reviewApi = {
  create: (data: {
    doctorId: string;
    appointmentId?: string;
    rating: number;
    comment: string;
    familyMemberName?: string;
    familyMemberRelation?: string;
  }) => api.post('/reviews', data),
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
  getSettings: () => api.get('/admin/settings'),
  updateSettings: (data: any) => api.put('/admin/settings', data),
};

export const telegramApi = {
  getStatus: () => api.get('/telegram/status'),
  generateLink: () => api.post('/telegram/link'),
  unlink: () => api.delete('/telegram/unlink'),
  test: () => api.post('/telegram/test'),
};

export default api;
