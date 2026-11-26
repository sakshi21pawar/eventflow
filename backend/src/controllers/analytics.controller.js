import mongoose from 'mongoose';
import Delivery from '../models/Delivery.js';
import DeliveryAttempt from '../models/DeliveryAttempt.js';
import Endpoint from '../models/Endpoint.js';
import Event from '../models/Event.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const CUSTOM_RANGE_MAX_DAYS = 90;
const RANGE_KEYS = ['24h', '7d', '30d', 'custom'];

const badRequest = (res, error) => res.status(400).json({ error });

const workspaceObjectId = (req, res) => {
  const workspaceId = req.user?.workspaceId;
  if (!workspaceId || !mongoose.Types.ObjectId.isValid(workspaceId)) {
    res.status(403).json({ error: 'Authenticated user has no valid workspace.' });
    return null;
  }
  return new mongoose.Types.ObjectId(workspaceId);
};

const parseCalendarDate = (value, label) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { error: `${label} must use YYYY-MM-DD format.` };
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return { error: `${label} is not a valid calendar date.` };
  }
  return { value: date };
};

const getRange = (query, now = new Date()) => {
  const key = query.range === undefined ? '7d' : query.range;
  if (typeof key !== 'string' || !RANGE_KEYS.includes(key)) {
    return { error: `range must be one of: ${RANGE_KEYS.join(', ')}.` };
  }

  if (key === '24h') {
    const end = new Date(now);
    end.setUTCMinutes(0, 0, 0);
    end.setTime(end.getTime() + HOUR_MS);
    return { value: { key, from: new Date(end.getTime() - 24 * HOUR_MS), to: end, granularity: 'hour', bucketCount: 24 } };
  }

  if (key === '7d' || key === '30d') {
    const bucketCount = key === '7d' ? 7 : 30;
    const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    const from = new Date(to.getTime() - bucketCount * DAY_MS);
    return { value: { key, from, to, granularity: 'day', bucketCount } };
  }

  const fromResult = parseCalendarDate(query.from, 'from');
  if (fromResult.error) return { error: fromResult.error };
  const toResult = parseCalendarDate(query.to, 'to');
  if (toResult.error) return { error: toResult.error };
  const from = fromResult.value;
  const to = new Date(toResult.value.getTime() + DAY_MS);
  if (from >= to) return { error: 'from must be on or before to.' };
  const days = Math.round((to - from) / DAY_MS);
  if (days > CUSTOM_RANGE_MAX_DAYS) return { error: `Custom date ranges cannot exceed ${CUSTOM_RANGE_MAX_DAYS} days.` };
  return { value: { key, from, to, granularity: 'day', bucketCount: days } };
};

const bucketDateExpression = (granularity) => ({
  $dateTrunc: { date: '$createdAt', unit: granularity, timezone: 'UTC' },
});

const makeBuckets = (range) => Array.from({ length: range.bucketCount }, (_, index) => {
  const date = new Date(range.from.getTime() + index * (range.granularity === 'hour' ? HOUR_MS : DAY_MS));
  return { key: date.toISOString(), date };
});

const roundedRate = (numerator, denominator) => denominator
  ? Math.round((numerator / denominator) * 1000) / 10
  : null;

export const getAnalytics = async (req, res, next) => {
  try {
    const workspaceId = workspaceObjectId(req, res);
    if (!workspaceId) return;
    const parsedRange = getRange(req.query);
    if (parsedRange.error) return badRequest(res, parsedRange.error);
    const range = parsedRange.value;
    const dateFilter = { $gte: range.from, $lt: range.to };
    const deliveryMatch = { workspaceId, createdAt: dateFilter };
    const attemptPipeline = [
      { $match: { startedAt: dateFilter } },
      {
        $lookup: {
          from: Delivery.collection.name,
          let: { parentDeliveryId: '$deliveryId' },
          pipeline: [
            { $match: { $expr: { $and: [
              { $eq: ['$_id', '$$parentDeliveryId'] },
              { $eq: ['$workspaceId', workspaceId] },
            ] } } },
            { $project: { _id: 1 } },
          ],
          as: 'workspaceDelivery',
        },
      },
      { $match: { 'workspaceDelivery.0': { $exists: true } } },
      {
        $facet: {
          totals: [{ $group: {
            _id: null,
            totalAttempts: { $sum: 1 },
            successfulAttempts: { $sum: { $cond: [{ $eq: ['$status', 'success'] }, 1, 0] } },
            failedAttempts: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
          } }],
          deliveries: [
            { $group: {
              _id: '$deliveryId',
              attempts: { $sum: 1 },
              retryAttempts: { $sum: { $cond: [{ $gt: ['$attemptNumber', 1] }, 1, 0] } },
            } },
            { $group: {
              _id: null,
              deliveryCount: { $sum: 1 },
              deliveriesRequiringRetries: { $sum: { $cond: [{ $gt: ['$retryAttempts', 0] }, 1, 0] } },
              totalAttempts: { $sum: '$attempts' },
            } },
          ],
        },
      },
    ];

    const [eventCount, deliveryStatusGroups, eventBuckets, deliveryBuckets, endpointGroups, attemptFacets, endpoints] = await Promise.all([
      Event.countDocuments({ workspaceId, createdAt: dateFilter }),
      Delivery.aggregate([
        { $match: deliveryMatch },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Event.aggregate([
        { $match: { workspaceId, createdAt: dateFilter } },
        { $group: { _id: bucketDateExpression(range.granularity), count: { $sum: 1 } } },
      ]),
      Delivery.aggregate([
        { $match: deliveryMatch },
        { $group: { _id: { bucket: bucketDateExpression(range.granularity), status: '$status' }, count: { $sum: 1 } } },
      ]),
      Delivery.aggregate([
        { $match: deliveryMatch },
        { $group: { _id: { endpointId: '$endpointId', status: '$status' }, count: { $sum: 1 } } },
      ]),
      DeliveryAttempt.aggregate(attemptPipeline),
      Endpoint.find({ workspaceId }).select('_id name enabled createdAt').sort({ createdAt: 1 }).lean(),
    ]);

    const statusCounts = { pending: 0, processing: 0, success: 0, failed: 0, failed_permanent: 0 };
    for (const group of deliveryStatusGroups) if (Object.hasOwn(statusCounts, group._id)) statusCounts[group._id] = group.count;
    const completedDeliveries = statusCounts.success + statusCounts.failed + statusCounts.failed_permanent;
    const deliveryTotal = Object.values(statusCounts).reduce((sum, count) => sum + count, 0);

    const eventCountByBucket = new Map(eventBuckets.map((row) => [new Date(row._id).toISOString(), row.count]));
    const deliveryCountByBucket = new Map();
    for (const row of deliveryBuckets) {
      const key = new Date(row._id.bucket).toISOString();
      const counts = deliveryCountByBucket.get(key) || { success: 0, failed: 0, failedPermanent: 0, pending: 0, processing: 0 };
      if (row._id.status === 'failed_permanent') counts.failedPermanent += row.count;
      else if (Object.hasOwn(counts, row._id.status)) counts[row._id.status === 'failed' ? 'failed' : row._id.status] += row.count;
      deliveryCountByBucket.set(key, counts);
    }

    const endpointCountByStatus = new Map();
    for (const row of endpointGroups) {
      const endpointId = String(row._id.endpointId);
      const counts = endpointCountByStatus.get(endpointId) || { total: 0, success: 0, failed: 0, failedPermanent: 0, pendingProcessing: 0 };
      counts.total += row.count;
      if (row._id.status === 'success') counts.success += row.count;
      else if (row._id.status === 'failed') counts.failed += row.count;
      else if (row._id.status === 'failed_permanent') counts.failedPermanent += row.count;
      else counts.pendingProcessing += row.count;
      endpointCountByStatus.set(endpointId, counts);
    }

    const attemptSummary = attemptFacets[0] || { totals: [], deliveries: [] };
    const attemptTotals = attemptSummary.totals[0] || { totalAttempts: 0, successfulAttempts: 0, failedAttempts: 0 };
    const attemptDeliveryTotals = attemptSummary.deliveries[0] || { deliveryCount: 0, deliveriesRequiringRetries: 0, totalAttempts: 0 };

    return res.json({
      range: { key: range.key, from: range.from, to: range.to, granularity: range.granularity, timeZone: 'UTC' },
      summary: {
        totalEvents: eventCount,
        totalDeliveries: deliveryTotal,
        successfulDeliveries: statusCounts.success,
        failedDeliveries: statusCounts.failed,
        permanentlyFailedDeliveries: statusCounts.failed_permanent,
        pendingDeliveries: statusCounts.pending,
        processingDeliveries: statusCounts.processing,
        completedDeliveries,
        successRate: roundedRate(statusCounts.success, completedDeliveries),
      },
      eventVolume: makeBuckets(range).map(({ key, date }) => ({ date, count: eventCountByBucket.get(key) || 0 })),
      deliveryPerformance: makeBuckets(range).map(({ key, date }) => ({
        date,
        successful: deliveryCountByBucket.get(key)?.success || 0,
        failed: deliveryCountByBucket.get(key)?.failed || 0,
        permanentlyFailed: deliveryCountByBucket.get(key)?.failedPermanent || 0,
      })),
      endpoints: endpoints.map((endpoint) => {
        const counts = endpointCountByStatus.get(String(endpoint._id)) || { total: 0, success: 0, failed: 0, failedPermanent: 0, pendingProcessing: 0 };
        const completed = counts.success + counts.failed + counts.failedPermanent;
        return {
          id: endpoint._id,
          name: endpoint.name,
          enabled: endpoint.enabled,
          totalDeliveries: counts.total,
          successfulDeliveries: counts.success,
          failedDeliveries: counts.failed + counts.failedPermanent,
          permanentlyFailedDeliveries: counts.failedPermanent,
          pendingProcessing: counts.pendingProcessing,
          completedDeliveries: completed,
          successRate: roundedRate(counts.success, completed),
        };
      }),
      retries: {
        totalAttempts: attemptTotals.totalAttempts,
        successfulAttempts: attemptTotals.successfulAttempts,
        failedAttempts: attemptTotals.failedAttempts,
        deliveriesWithAttempts: attemptDeliveryTotals.deliveryCount,
        deliveriesRequiringRetries: attemptDeliveryTotals.deliveriesRequiringRetries,
        averageAttemptsPerDelivery: attemptDeliveryTotals.deliveryCount
          ? Math.round((attemptDeliveryTotals.totalAttempts / attemptDeliveryTotals.deliveryCount) * 100) / 100
          : null,
      },
    });
  } catch (error) {
    next(error);
  }
};

export default { getAnalytics };
