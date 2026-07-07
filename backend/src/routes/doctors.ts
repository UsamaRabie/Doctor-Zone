import { Router } from 'express';
import {
  getDoctors,
  getDoctorById,
  getMyDoctorProfile,
  updateDoctorProfile,
  getDoctorAppointments,
  getDoctorWeeklyView,
  getDoctorStats,
  updateSlot,
  addTimeSlots,
  deleteTimeSlot,
  toggleWorkingDay,
  saveWorkingDays,
  smartSearch,
} from '../controllers/doctorController';
import { protect, authorize } from '../middleware/auth';
import { uploadSingleImage } from '../middleware/upload';

const router = Router();

router.get('/', getDoctors);
router.get('/smart-search', smartSearch);
router.get('/me', protect, authorize('doctor'), getMyDoctorProfile);
router.get('/weekly-view', protect, authorize('doctor'), getDoctorWeeklyView);
router.get('/appointments/list', protect, authorize('doctor'), getDoctorAppointments);
router.get('/stats/dashboard', protect, authorize('doctor'), getDoctorStats);
router.get('/:id', getDoctorById);
router.put('/profile', protect, authorize('doctor'), uploadSingleImage, updateDoctorProfile);
router.put('/slots/update', protect, authorize('doctor'), updateSlot);
router.post('/slots', protect, authorize('doctor'), addTimeSlots);
router.delete('/slots/:day/:slotId', protect, authorize('doctor'), deleteTimeSlot);
router.put('/working-hours/:day/toggle', protect, authorize('doctor'), toggleWorkingDay);
router.put('/working-days', protect, authorize('doctor'), saveWorkingDays);

export default router;
