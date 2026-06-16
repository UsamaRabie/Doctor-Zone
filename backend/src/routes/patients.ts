import { Router } from 'express';
import {
  toggleFavoriteDoctor,
  getFavoriteDoctors,
  updatePatientProfile,
} from '../controllers/patientController';
import { protect, authorize } from '../middleware/auth';

const router = Router();

router.put('/profile', protect, authorize('patient'), updatePatientProfile);
router.post('/favorites/:doctorId', protect, authorize('patient'), toggleFavoriteDoctor);
router.get('/favorites', protect, authorize('patient'), getFavoriteDoctors);

export default router;
