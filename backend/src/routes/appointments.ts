import { Router } from 'express';
import {
  bookAppointment,
  updateAppointmentStatus,
  getPatientAppointments,
  cancelAppointment,
} from '../controllers/appointmentController';
import { protect, authorize } from '../middleware/auth';

const router = Router();

router.post('/', protect, authorize('patient'), bookAppointment);
router.get('/my-appointments', protect, authorize('patient'), getPatientAppointments);
router.put('/:id/status', protect, updateAppointmentStatus);
router.put('/:id/cancel', protect, cancelAppointment);

export default router;
