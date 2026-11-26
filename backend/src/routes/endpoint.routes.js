import { Router } from 'express';
import {
  createEndpoint,
  listEndpoints,
  getEndpoint,
  updateEndpoint,
  deleteEndpoint,
} from '../controllers/endpoint.controller.js';
import { authJwt } from '../middleware/authJwt.js';

const router = Router();

// Protect all endpoint management routes with JWT authentication
router.use(authJwt);

router.post('/', createEndpoint);
router.get('/', listEndpoints);
router.get('/:id', getEndpoint);
router.put('/:id', updateEndpoint);
router.delete('/:id', deleteEndpoint);

export default router;
