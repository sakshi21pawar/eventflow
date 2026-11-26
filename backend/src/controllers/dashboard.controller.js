import mongoose from 'mongoose';
import ApiKey from '../models/ApiKey.js';
import Delivery from '../models/Delivery.js';
import DeliveryAttempt from '../models/DeliveryAttempt.js';
import Endpoint from '../models/Endpoint.js';
import Event from '../models/Event.js';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import { DELIVERY_QUEUE_NAME } from '../queues/delivery.queue.js';

const requireWorkspace = (req, res) => {
  if (req.user?.workspaceId) return req.user.workspaceId;
  res.status(403).json({ error: 'Authenticated user has no workspace.' });
  return null;
};

const lastSevenDays = () => {
  const today = new Date();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 6));
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
  return { start, days };
};

const summarizeDeliveries = (grouped) => {
  const counts = Object.fromEntries(grouped.map(({ _id, count }) => [_id, count]));
  const successful = counts.success || 0;
  const failed = (counts.failed || 0) + (counts.failed_permanent || 0);
  const pending = (counts.pending || 0) + (counts.processing || 0);
  const total = successful + failed + pending;
  return {
    total,
    successful,
    failed,
    pending,
    successRate: total ? Math.round((successful / total) * 1000) / 10 : null,
  };
};

export const getOverview = async (req, res, next) => {
  try {
    const workspaceId = requireWorkspace(req, res);
    if (!workspaceId) return;
    const workspaceObjectId = new mongoose.Types.ObjectId(workspaceId);
    const { start, days } = lastSevenDays();

    const [totalEvents, groupedDeliveries, recentEvents, recentDeliveries, endpoints, endpointGroups, eventGroups, deliveryGroups] =
      await Promise.all([
        Event.countDocuments({ workspaceId }),
        Delivery.aggregate([
          { $match: { workspaceId: workspaceObjectId } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ]),
        Event.find({ workspaceId }).sort({ createdAt: -1 }).limit(8).select('eventId type createdAt'),
        Delivery.find({ workspaceId })
          .sort({ updatedAt: -1 })
          .limit(8)
          .populate('endpointId', 'name url'),
        Endpoint.find({ workspaceId }).sort({ createdAt: -1 }).select('name url subscribedEvents enabled createdAt'),
        Delivery.aggregate([
          { $match: { workspaceId: workspaceObjectId } },
          { $group: { _id: { endpointId: '$endpointId', status: '$status' }, count: { $sum: 1 }, lastUpdated: { $max: '$updatedAt' } } },
        ]),
        Event.aggregate([
          { $match: { workspaceId: workspaceObjectId, createdAt: { $gte: start } } },
          { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } }, count: { $sum: 1 } } },
        ]),
        Delivery.aggregate([
          { $match: { workspaceId: workspaceObjectId, createdAt: { $gte: start } } },
          { $group: { _id: { day: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } }, status: '$status' }, count: { $sum: 1 } } },
        ]),
      ]);

    const deliverySummary = summarizeDeliveries(groupedDeliveries);
    const eventDeliveryCounts = await Delivery.aggregate([
      { $match: { workspaceId: workspaceObjectId, eventId: { $in: recentEvents.map((event) => event.eventId) } } },
      { $group: { _id: '$eventId', count: { $sum: 1 } } },
    ]);
    const eventDeliveryMap = new Map(eventDeliveryCounts.map(({ _id, count }) => [_id, count]));
    const recentDeliveryIds = recentDeliveries.map((delivery) => delivery._id);
    const attempts = recentDeliveryIds.length
      ? await DeliveryAttempt.find({ deliveryId: { $in: recentDeliveryIds } }).sort({ createdAt: -1 }).select('deliveryId attemptNumber status httpStatusCode createdAt')
      : [];
    const latestAttemptByDelivery = new Map();
    for (const attempt of attempts) {
      if (!latestAttemptByDelivery.has(String(attempt.deliveryId))) latestAttemptByDelivery.set(String(attempt.deliveryId), attempt);
    }

    const endpointStats = new Map();
    for (const row of endpointGroups) {
      const key = String(row._id.endpointId);
      const stat = endpointStats.get(key) || { successful: 0, failed: 0, pending: 0, lastUpdated: null };
      if (row._id.status === 'success') stat.successful += row.count;
      else if (row._id.status === 'failed' || row._id.status === 'failed_permanent') stat.failed += row.count;
      else stat.pending += row.count;
      if (row.lastUpdated && (!stat.lastUpdated || row.lastUpdated > stat.lastUpdated)) stat.lastUpdated = row.lastUpdated;
      endpointStats.set(key, stat);
    }

    const eventVolumeMap = new Map(eventGroups.map(({ _id, count }) => [_id, count]));
    const chartByDay = new Map();
    for (const { _id, count } of deliveryGroups) {
      const row = chartByDay.get(_id.day) || { successful: 0, failed: 0, pending: 0 };
      if (_id.status === 'success') row.successful += count;
      else if (_id.status === 'failed' || _id.status === 'failed_permanent') row.failed += count;
      else row.pending += count;
      chartByDay.set(_id.day, row);
    }

    return res.json({
      stats: { totalEvents, ...deliverySummary },
      eventVolume: days.map((date) => ({ date, count: eventVolumeMap.get(date) || 0 })),
      deliveryVolume: days.map((date) => ({ date, ...(chartByDay.get(date) || { successful: 0, failed: 0, pending: 0 }) })),
      recentEvents: recentEvents.map((event) => ({
        eventId: event.eventId,
        type: event.type,
        createdAt: event.createdAt,
        deliveryCount: eventDeliveryMap.get(event.eventId) || 0,
      })),
      recentDeliveries: recentDeliveries.map((delivery) => {
        const latestAttempt = latestAttemptByDelivery.get(String(delivery._id));
        return {
          deliveryId: delivery._id,
          eventId: delivery.eventId,
          status: delivery.status,
          attemptCount: delivery.attemptCount,
          endpoint: delivery.endpointId ? { id: delivery.endpointId._id, name: delivery.endpointId.name, url: delivery.endpointId.url } : null,
          httpStatusCode: latestAttempt?.httpStatusCode ?? null,
          updatedAt: delivery.updatedAt,
        };
      }),
      endpoints: endpoints.map((endpoint) => {
        const stat = endpointStats.get(String(endpoint._id)) || { successful: 0, failed: 0, pending: 0, lastUpdated: null };
        const total = stat.successful + stat.failed + stat.pending;
        return {
          id: endpoint._id,
          name: endpoint.name,
          url: endpoint.url,
          subscribedEvents: endpoint.subscribedEvents,
          enabled: endpoint.enabled,
          createdAt: endpoint.createdAt,
          successful: stat.successful,
          failed: stat.failed,
          pending: stat.pending,
          deliveryCount: total,
          successRate: total ? Math.round((stat.successful / total) * 1000) / 10 : null,
          lastUpdated: stat.lastUpdated,
        };
      }),
      windowStart: start,
    });
  } catch (error) {
    next(error);
  }
};

export const getEventFlow = async (req, res, next) => {
  try {
    const workspaceId = requireWorkspace(req, res);
    if (!workspaceId) return;
    const workspaceObjectId = new mongoose.Types.ObjectId(workspaceId);
    const [workspace, user, apiKeys, endpointCount, eventCount, deliveryCounts, processingCount] = await Promise.all([
      Workspace.findById(workspaceId).select('name'),
      User.findById(req.user.userId).select('name email'),
      ApiKey.find({ workspaceId }).sort({ createdAt: -1 }).select('name keyPrefix createdAt'),
      Endpoint.countDocuments({ workspaceId }),
      Event.countDocuments({ workspaceId }),
      Delivery.aggregate([
        { $match: { workspaceId: workspaceObjectId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Delivery.countDocuments({ workspaceId, status: 'processing' }),
    ]);

    return res.json({
      workspace: { id: workspaceId, name: workspace?.name || 'Workspace' },
      producer: {
        user: user ? { name: user.name, email: user.email } : null,
        apiKeys: apiKeys.map((key) => ({ id: key._id, name: key.name, prefix: key.keyPrefix, createdAt: key.createdAt })),
        eventIngestionRoute: 'POST /api/v1/events',
        authentication: 'x-api-key or Authorization: Bearer <API key>',
      },
      persistence: {
        totalEvents: eventCount,
        totalDeliveries: deliveryCounts.reduce((sum, row) => sum + row.count, 0),
        deliveryStatuses: Object.fromEntries(deliveryCounts.map(({ _id, count }) => [_id, count])),
      },
      queue: {
        name: DELIVERY_QUEUE_NAME,
        available: false,
        counts: null,
        reason: 'BullMQ jobs do not include workspace metadata, so queue-wide counts cannot be exposed safely per workspace.',
      },
      worker: {
        processingDeliveries: processingCount,
        health: 'not_instrumented',
      },
      endpointCount,
    });
  } catch (error) {
    next(error);
  }
};

export default { getOverview, getEventFlow };
