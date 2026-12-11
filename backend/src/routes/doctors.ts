import { Router } from 'express';
import {
  getDoctors,
  getDoctorById,
  getMyDoctorProfile,
  updateDoctorProfile,
  getDoctorAppointments,
  getDoctorPatients,
  getDoctorWeeklyView,
  getDoctorStats,
  getPublicStats,
  updateSlot,
  addTimeSlots,
  deleteTimeSlot,
  restoreTimeSlot,
  getDeletedSlots,
  toggleWorkingDay,
  saveWorkingDays,
  smartSearch,
} from '../controllers/doctorController';
import {
  listAssistants,
  createAssistant,
  updateAssistant,
  deleteAssistant,
} from '../controllers/assistantController';
import { protect, authorize } from '../middleware/auth';
import { uploadSingleImage } from '../middleware/upload';

const router = Router();

router.get('/', getDoctors);
router.get('/smart-search', smartSearch);
router.get('/public-stats', getPublicStats);

// An assistant works on the doctor's appointments, so the two read the same
// endpoints. Anything that changes the practice itself (profile, schedule,
// slots, earnings, reviews) stays with the doctor.
router.get('/me', protect, authorize('doctor'), getMyDoctorProfile);
router.get('/weekly-view', protect, authorize('doctor', 'assistant'), getDoctorWeeklyView);
router.get('/appointments/list', protect, authorize('doctor', 'assistant'), getDoctorAppointments);
router.get('/patients', protect, authorize('doctor', 'assistant'), getDoctorPatients);
router.get('/stats/dashboard', protect, authorize('doctor'), getDoctorStats);

// Assistants are created and managed by their own doctor.
router.get('/assistants', protect, authorize('doctor'), listAssistants);
router.post('/assistants', protect, authorize('doctor'), createAssistant);
router.put('/assistants/:id', protect, authorize('doctor'), updateAssistant);
router.delete('/assistants/:id', protect, authorize('doctor'), deleteAssistant);

router.get('/:id', getDoctorById);

router.put('/profile', protect, authorize('doctor'), uploadSingleImage, updateDoctorProfile);
router.put('/slots/update', protect, authorize('doctor'), updateSlot);
router.get('/slots/deleted', protect, authorize('doctor'), getDeletedSlots);
router.post('/slots/restore', protect, authorize('doctor'), restoreTimeSlot);
router.post('/slots', protect, authorize('doctor'), addTimeSlots);
router.delete('/slots/:day/:slotId', protect, authorize('doctor'), deleteTimeSlot);
router.put('/working-hours/:day/toggle', protect, authorize('doctor'), toggleWorkingDay);
router.put('/working-days', protect, authorize('doctor'), saveWorkingDays);

export default router;
