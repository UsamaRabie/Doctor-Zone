import { Router } from 'express';
import {
  bookAppointment,
  updateAppointmentStatus,
  getPatientAppointments,
  cancelAppointment,
  rescheduleAppointment,
  addTreatment,
  getQueueInfo,
  getPendingReviews,
} from '../controllers/appointmentController';
import { protect, authorize } from '../middleware/auth';

const router = Router();

router.post('/', protect, authorize('patient'), bookAppointment);
router.get('/my-appointments', protect, authorize('patient'), getPatientAppointments);
router.get('/pending-reviews', protect, authorize('patient'), getPendingReviews);
router.get('/queue/:doctorId', protect, getQueueInfo);
router.put('/:id/status', protect, updateAppointmentStatus);
router.put('/:id/reschedule', protect, rescheduleAppointment);
router.put('/:id/cancel', protect, cancelAppointment);
// Writing the treatment stays with the doctor who owns the appointment.
router.put('/:id/treatment', protect, authorize('doctor'), addTreatment);

export default router;
