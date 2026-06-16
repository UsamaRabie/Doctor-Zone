import { Router } from 'express';
import { register, login, googleAuth, getMe, updateProfile } from '../controllers/authController';
import { protect } from '../middleware/auth';
import { uploadSingleImage } from '../middleware/upload';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/google', googleAuth);
router.get('/me', protect, getMe);
router.put('/profile', protect, uploadSingleImage, updateProfile);

export default router;
