import { Router } from 'express';
import { authJwt } from '../middleware/authJwt.js';
import { getEventFlow, getOverview } from '../controllers/dashboard.controller.js';
import { getEventDetails, listEventTypes, listEvents } from '../controllers/eventExplorer.controller.js';
import { getDeliveryDetails, getDeliveryStats, listDeliveries, listDeliveryEventTypes } from '../controllers/deliveryExplorer.controller.js';
import { getAnalytics } from '../controllers/analytics.controller.js';

const router = Router();
router.use(authJwt);
router.get('/overview', getOverview);
router.get('/event-flow', getEventFlow);
router.get('/events/types', listEventTypes);
router.get('/events', listEvents);
router.get('/events/:eventId', getEventDetails);
router.get('/deliveries/types', listDeliveryEventTypes);
router.get('/deliveries/stats', getDeliveryStats);
router.get('/deliveries', listDeliveries);
router.get('/deliveries/:id', getDeliveryDetails);
router.get('/analytics', getAnalytics);

export default router;
