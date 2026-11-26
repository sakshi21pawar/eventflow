import { Router } from 'express';
import { authJwt } from '../middleware/authJwt.js';
import { replayDelivery } from '../controllers/delivery.controller.js';

const router = Router();
router.post('/:deliveryId/replay', authJwt, replayDelivery);

export default router;
