import { Router } from 'express';
import { generateKey, listKeys, revokeKey } from '../controllers/apiKey.controller.js';
import { authJwt } from '../middleware/authJwt.js';

const router = Router();

// Protect every management operation with JWT authentication.
router.use(authJwt);
router.get('/', listKeys);
router.post('/', generateKey);
router.post('/:id/revoke', revokeKey);

export default router;
