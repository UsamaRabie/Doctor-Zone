import { Router } from 'express';
import {
  getDashboardStats,
  manageDoctors,
  verifyDoctor,
  toggleUserStatus,
  getPatients,
  getAllReviews,
  getAllUsers,
  getAdminAnalytics,
  getSystemSettings,
  updateSystemSettings,
} from '../controllers/adminController';
import { protect, authorize } from '../middleware/auth';

const router = Router();

router.get('/dashboard', protect, authorize('admin'), getDashboardStats);
router.get('/doctors', protect, authorize('admin'), manageDoctors);
router.put('/doctors/:id/verify', protect, authorize('admin'), verifyDoctor);
router.put('/users/:id/toggle-status', protect, authorize('admin'), toggleUserStatus);
router.get('/patients', protect, authorize('admin'), getPatients);
router.get('/reviews', protect, authorize('admin'), getAllReviews);
router.get('/users', protect, authorize('admin'), getAllUsers);
router.get('/analytics', protect, authorize('admin'), getAdminAnalytics);
router.get('/settings', protect, authorize('admin'), getSystemSettings);
router.put('/settings', protect, authorize('admin'), updateSystemSettings);

export default router;
