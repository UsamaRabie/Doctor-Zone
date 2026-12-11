import { Router } from 'express';
import {
  getMyProfile,
  updateMyProfile,
  getFamilyMembers,
  addFamilyMember,
  updateFamilyMember,
  deleteFamilyMember,
  getMedicalHistory,
  addMedicalHistory,
  getLabResults,
  addLabResult,
  uploadLabResultFile,
  deleteLabResult,
  getChronicDiseases,
  addChronicDisease,
  getFavorites,
  toggleFavorite,
  getSharedPatientData,
  getPatientFullHistoryForDoctor,
  getMyTreatments,
} from '../controllers/patientController';
import { protect, authorize } from '../middleware/auth';
import { uploadLabFile } from '../middleware/upload';

const router = Router();

router.get('/profile', protect, authorize('patient'), getMyProfile);
router.put('/profile', protect, authorize('patient'), updateMyProfile);

router.get('/family', protect, authorize('patient'), getFamilyMembers);
router.post('/family', protect, authorize('patient'), addFamilyMember);
router.put('/family/:memberId', protect, authorize('patient'), updateFamilyMember);
router.delete('/family/:memberId', protect, authorize('patient'), deleteFamilyMember);

router.get('/medical-history', protect, authorize('patient'), getMedicalHistory);
router.post('/medical-history', protect, authorize('patient', 'doctor'), addMedicalHistory);

router.get('/lab-results', protect, authorize('patient'), getLabResults);
router.post('/lab-results', protect, authorize('patient'), addLabResult);
router.post('/lab-results/upload', protect, authorize('patient'), uploadLabFile, uploadLabResultFile);
router.delete('/lab-results/:id', protect, authorize('patient'), deleteLabResult);

router.get('/chronic-diseases', protect, authorize('patient'), getChronicDiseases);
router.post('/chronic-diseases', protect, authorize('patient'), addChronicDisease);

router.get('/favorites', protect, authorize('patient'), getFavorites);
router.get('/treatments', protect, authorize('patient'), getMyTreatments);
router.post('/favorites/:doctorId', protect, authorize('patient'), toggleFavorite);

router.get('/:patientId/shared', protect, authorize('doctor'), getSharedPatientData);
router.get('/:patientId/full-history', protect, authorize('doctor', 'assistant'), getPatientFullHistoryForDoctor);

export default router;
