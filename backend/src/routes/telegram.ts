import { Router } from 'express';
import { generateLink, unlinkTelegram, getStatus, testBot } from '../controllers/telegramController';
import { protect } from '../middleware/auth';

const router = Router();

router.get('/status', protect, getStatus);
router.post('/link', protect, generateLink);
router.delete('/unlink', protect, unlinkTelegram);
router.post('/test', protect, testBot);

export default router;
