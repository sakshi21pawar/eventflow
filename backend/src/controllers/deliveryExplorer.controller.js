import mongoose from 'mongoose';
import Delivery from '../models/Delivery.js';
import DeliveryAttempt from '../models/DeliveryAttempt.js';
import Endpoint from '../models/Endpoint.js';
import Event from '../models/Event.js';

const DELIVERY_STATUSES = ['pending', 'processing', 'success', 'failed', 'failed_permanent'];
const PAGE_SIZE_MAX = 100;

const badRequest = (res, error) => res.status(400).json({ error });

const requireWorkspaceId = (req, res) => {
  const id = req.user?.workspaceId;
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    res.status(403).json({ error: 'Authenticated user has no valid workspace.' });
    return null;
  }
  return new mongoose.Types.ObjectId(id);
};

const parseInteger = (value, fallback, label, max = Number.MAX_SAFE_INTEGER) => {
  if (value === undefined) return { value: fallback };
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return { error: `${label} must be a positive integer.` };
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) return { error: `${label} must be between 1 and ${max}.` };
  return { value: parsed };
};

const parseDate = (value, label, endOfDay = false) => {
  if (value === undefined) return { value: undefined };
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return { error: `${label} must use YYYY-MM-DD format.` };
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return { error: `${label} is not a valid calendar date.` };
  if (endOfDay) date.setUTCDate(date.getUTCDate() + 1);
  return { value: date };
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const eventTypeLookup = (workspaceId, eventType) => [
  {
    $lookup: {
      from: Event.collection.name,
      let: { linkedEventId: '$eventId' },
      pipeline: [
        { $match: { $expr: { $and: [
          { $eq: ['$eventId', '$$linkedEventId'] },
          { $eq: ['$workspaceId', workspaceId] },
          { $eq: ['$type', eventType] },
        ] } } },
        { $project: { _id: 1 } },
      ],
      as: 'matchingEvent',
    },
  },
  { $match: { 'matchingEvent.0': { $exists: true } } },
];

const buildFilter = (req, res, workspaceId) => {
  const { status, endpointId, eventType, search } = req.query;
  if (status !== undefined && (typeof status !== 'string' || !DELIVERY_STATUSES.includes(status))) {
    badRequest(res, `status must be one of: ${DELIVERY_STATUSES.join(', ')}.`);
    return null;
  }
  if (endpointId !== undefined && (typeof endpointId !== 'string' || !mongoose.Types.ObjectId.isValid(endpointId))) {
    badRequest(res, 'endpointId must be a valid endpoint ID.');
    return null;
  }
  if (eventType !== undefined && (typeof eventType !== 'string' || eventType.length > 120)) {
    badRequest(res, 'eventType must be a string no longer than 120 characters.');
    return null;
  }
  if (search !== undefined && (typeof search !== 'string' || search.length > 200)) {
    badRequest(res, 'search must be a string no longer than 200 characters.');
    return null;
  }

  const filter = { workspaceId };
  if (status) filter.status = status;
  if (endpointId) filter.endpointId = new mongoose.Types.ObjectId(endpointId);

  const from = parseDate(req.query.from, 'from');
  if (from.error) {
    badRequest(res, from.error);
    return null;
  }
  const to = parseDate(req.query.to, 'to', true);
  if (to.error) {
    badRequest(res, to.error);
    return null;
  }
  if (from.value && to.value && from.value >= to.value) {
    badRequest(res, 'from must be on or before to.');
    return null;
  }
  if (from.value || to.value) {
    filter.createdAt = {};
    if (from.value) filter.createdAt.$gte = from.value;
    if (to.value) filter.createdAt.$lt = to.value;
  }

  const normalizedSearch = search?.trim();
  if (normalizedSearch) {
    const alternatives = [{ eventId: new RegExp(escapeRegex(normalizedSearch), 'i') }];
    if (/^[a-f\d]{1,24}$/i.test(normalizedSearch)) {
      const prefix = normalizedSearch.toLowerCase();
      const lowerBound = new mongoose.Types.ObjectId(prefix.padEnd(24, '0'));
      const nextPrefix = (BigInt(`0x${prefix}`) + 1n).toString(16);
      const idRange = { $gte: lowerBound };
      if (nextPrefix.length <= prefix.length) {
        idRange.$lt = new mongoose.Types.ObjectId(nextPrefix.padStart(prefix.length, '0').padEnd(24, '0'));
      } else {
        idRange.$lte = new mongoose.Types.ObjectId('f'.repeat(24));
      }
      alternatives.push({ _id: idRange });
    }
    filter.$or = alternatives;
  }
  return { filter, eventType: eventType || undefined };
};

const applyEventType = (pipeline, workspaceId, eventType) => eventType
  ? [...pipeline, ...eventTypeLookup(workspaceId, eventType)]
  : pipeline;

export const listDeliveryEventTypes = async (req, res, next) => {
  try {
    const workspaceId = requireWorkspaceId(req, res);
    if (!workspaceId) return;
    const types = await Event.distinct('type', { workspaceId });
    return res.json({ types: types.sort((a, b) => a.localeCompare(b)) });
  } catch (error) {
    next(error);
  }
};

export const getDeliveryStats = async (req, res, next) => {
  try {
    const workspaceId = requireWorkspaceId(req, res);
    if (!workspaceId) return;
    const counts = Object.fromEntries(DELIVERY_STATUSES.map((status) => [status, 0]));
    const rows = await Delivery.aggregate([
      { $match: { workspaceId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);
    for (const row of rows) if (Object.hasOwn(counts, row._id)) counts[row._id] = row.count;
    const total = DELIVERY_STATUSES.reduce((sum, status) => sum + counts[status], 0);
    return res.json({
      stats: {
        total,
        success: counts.success,
        pendingProcessing: counts.pending + counts.processing,
        pending: counts.pending,
        processing: counts.processing,
        failed: counts.failed,
        failedPermanent: counts.failed_permanent,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const listDeliveries = async (req, res, next) => {
  try {
    const workspaceId = requireWorkspaceId(req, res);
    if (!workspaceId) return;
    const pageResult = parseInteger(req.query.page, 1, 'page');
    if (pageResult.error) return badRequest(res, pageResult.error);
    const sizeResult = parseInteger(req.query.pageSize, 10, 'pageSize', PAGE_SIZE_MAX);
    if (sizeResult.error) return badRequest(res, sizeResult.error);
    const parsed = buildFilter(req, res, workspaceId);
    if (!parsed) return;

    const basePipeline = applyEventType([{ $match: parsed.filter }], workspaceId, parsed.eventType);
    const [countRow] = await Delivery.aggregate([...basePipeline, { $count: 'total' }]);
    const total = countRow?.total || 0;
    const pageSize = sizeResult.value;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(pageResult.value, totalPages);
    const deliveries = await Delivery.aggregate([
      ...basePipeline,
      { $sort: { createdAt: -1, _id: -1 } },
      { $skip: (page - 1) * pageSize },
      { $limit: pageSize },
      { $project: { workspaceId: 1, eventId: 1, endpointId: 1, status: 1, attemptCount: 1, createdAt: 1, updatedAt: 1 } },
    ]);

    const deliveryIds = deliveries.map((item) => item._id);
    const eventIds = [...new Set(deliveries.map((item) => item.eventId))];
    const [endpoints, events, latestAttempts] = await Promise.all([
      Endpoint.find({ _id: { $in: deliveries.map((item) => item.endpointId) }, workspaceId })
        .select('name url enabled')
        .lean(),
      Event.find({ eventId: { $in: eventIds }, workspaceId })
        .select('eventId type')
        .lean(),
      DeliveryAttempt.aggregate([
        { $match: { deliveryId: { $in: deliveryIds } } },
        { $group: { _id: '$deliveryId', latestAttemptAt: { $max: '$completedAt' } } },
      ]),
    ]);
    const endpointById = new Map(endpoints.map((item) => [String(item._id), item]));
    const eventById = new Map(events.map((item) => [item.eventId, item]));
    const attemptByDeliveryId = new Map(latestAttempts.map((item) => [String(item._id), item.latestAttemptAt]));

    return res.json({
      deliveries: deliveries.map((delivery) => ({
        ...delivery,
        event: eventById.get(delivery.eventId) || null,
        endpoint: endpointById.get(String(delivery.endpointId)) || null,
        latestAttemptAt: attemptByDeliveryId.get(String(delivery._id)) || null,
      })),
      pagination: { page, pageSize, total, totalPages },
    });
  } catch (error) {
    next(error);
  }
};

export const getDeliveryDetails = async (req, res, next) => {
  try {
    const workspaceId = requireWorkspaceId(req, res);
    if (!workspaceId) return;
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ error: 'Delivery not found.' });

    const delivery = await Delivery.findOne({ _id: id, workspaceId })
      .select('_id workspaceId eventId endpointId status attemptCount createdAt updatedAt')
      .lean();
    if (!delivery) return res.status(404).json({ error: 'Delivery not found.' });

    const [event, endpoint, attempts] = await Promise.all([
      Event.findOne({ eventId: delivery.eventId, workspaceId }).select('eventId type data createdAt updatedAt').lean(),
      Endpoint.findOne({ _id: delivery.endpointId, workspaceId }).select('name url enabled createdAt updatedAt').lean(),
      DeliveryAttempt.find({ deliveryId: delivery._id })
        .select('attemptNumber status httpStatusCode responseBody errorMessage durationMs startedAt completedAt createdAt updatedAt')
        .sort({ attemptNumber: 1, startedAt: 1, _id: 1 })
        .lean(),
    ]);

    return res.json({ delivery, event: event || null, endpoint: endpoint || null, attempts });
  } catch (error) {
    next(error);
  }
};

export default { listDeliveryEventTypes, getDeliveryStats, listDeliveries, getDeliveryDetails };
