import { Router } from 'express';
import {
  getDoctors,
  getDoctorById,
  getMyDoctorProfile,
  updateDoctorProfile,
  getDoctorAppointments,
  getDoctorStats,
  updateSlot,
  addTimeSlots,
  deleteTimeSlot,
} from '../controllers/doctorController';
import { protect, authorize } from '../middleware/auth';
import { uploadSingleImage } from '../middleware/upload';

const router = Router();

router.get('/', getDoctors);
router.get('/me', protect, authorize('doctor'), getMyDoctorProfile);
router.get('/:id', getDoctorById);
router.put('/profile', protect, authorize('doctor'), uploadSingleImage, updateDoctorProfile);
router.get('/appointments/list', protect, authorize('doctor'), getDoctorAppointments);
router.get('/stats/dashboard', protect, authorize('doctor'), getDoctorStats);
router.put('/slots/update', protect, authorize('doctor'), updateSlot);
router.post('/slots', protect, authorize('doctor'), addTimeSlots);
router.delete('/slots/:day/:slotId', protect, authorize('doctor'), deleteTimeSlot);

export default router;
