import { Router } from 'express';
import { sendMessage, getConversation, getConversations } from '../controllers/messageController';
import { protect } from '../middleware/auth';

const router = Router();

router.post('/', protect, sendMessage);
router.get('/conversations', protect, getConversations);
router.get('/:userId', protect, getConversation);

export default router;
