import { Router } from 'express';
import { ingestEvent } from '../controllers/event.controller.js';
import { authApiKey } from '../middleware/authApiKey.js';

const router = Router();

// POST /api/v1/events - protected by API key authentication
router.post('/', authApiKey, ingestEvent);

export default router;
