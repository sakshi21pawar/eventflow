import crypto from 'crypto';
import mongoose from 'mongoose';
import Endpoint from '../models/Endpoint.js';
import { resolvePublicHttpUrl } from '../utils/ssrf.js';

/**
 * Create a new endpoint destination for the authenticated user's workspace.
 * POST /api/endpoints
 */
export const createEndpoint = async (req, res, next) => {
  try {
    const { name, url, subscribedEvents } = req.body || {};
    const workspaceId = req.user?.workspaceId;

    if (!workspaceId) {
      return res.status(400).json({ error: 'Authenticated user has no associated workspace.' });
    }

    // 1. Validate required fields
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Endpoint name is required.' });
    }

    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: 'A valid HTTP or HTTPS URL is required.' });
    }
    try {
      await resolvePublicHttpUrl(url.trim());
    } catch (validationError) {
      return res.status(400).json({ error: validationError.message });
    }

    if (
      !subscribedEvents ||
      !Array.isArray(subscribedEvents) ||
      subscribedEvents.length === 0 ||
      !subscribedEvents.every((e) => typeof e === 'string' && e.trim().length > 0)
    ) {
      return res.status(400).json({
        error: 'subscribedEvents must be a non-empty array of event type strings.',
      });
    }

    // 2. Generate cryptographically secure signing secret (whsec_...)
    const signingSecret = `whsec_${crypto.randomBytes(24).toString('hex')}`;

    // 3. Save endpoint scoped strictly to the authenticated workspace
    const endpoint = await Endpoint.create({
      workspaceId,
      name: name.trim(),
      url: url.trim(),
      subscribedEvents: subscribedEvents.map((e) => e.trim()),
      signingSecret,
      enabled: true,
    });

    // 4. Return signingSecret ONLY in the creation response
    return res.status(201).json({
      message: 'Endpoint created successfully. Store the signing secret safely.',
      endpoint: {
        id: endpoint._id,
        name: endpoint.name,
        url: endpoint.url,
        subscribedEvents: endpoint.subscribedEvents,
        enabled: endpoint.enabled,
        signingSecret: endpoint.signingSecret,
        workspaceId: endpoint.workspaceId,
        createdAt: endpoint.createdAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * List all endpoints for the authenticated user's workspace.
 * GET /api/endpoints
 */
export const listEndpoints = async (req, res, next) => {
  try {
    const workspaceId = req.user?.workspaceId;

    // Never expose signingSecret in list responses
    const endpoints = await Endpoint.find({ workspaceId })
      .select('-signingSecret')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      endpoints,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve a single endpoint by ID (scoped to workspace).
 * GET /api/endpoints/:id
 */
export const getEndpoint = async (req, res, next) => {
  try {
    const { id } = req.params;
    const workspaceId = req.user?.workspaceId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ error: 'Endpoint not found.' });
    }

    const endpoint = await Endpoint.findOne({ _id: id, workspaceId }).select('-signingSecret');

    if (!endpoint) {
      return res.status(404).json({ error: 'Endpoint not found.' });
    }

    return res.status(200).json({
      endpoint,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update an endpoint (name, url, subscribedEvents, enabled).
 * PUT /api/endpoints/:id
 */
export const updateEndpoint = async (req, res, next) => {
  try {
    const { id } = req.params;
    const workspaceId = req.user?.workspaceId;
    const { name, url, subscribedEvents, enabled } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ error: 'Endpoint not found.' });
    }

    const endpoint = await Endpoint.findOne({ _id: id, workspaceId });

    if (!endpoint) {
      return res.status(404).json({ error: 'Endpoint not found.' });
    }

    // Apply validated updates (workspaceId and signingSecret cannot be changed)
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ error: 'Endpoint name cannot be empty.' });
      }
      endpoint.name = name.trim();
    }

    if (url !== undefined) {
      if (typeof url !== 'string') {
        return res.status(400).json({ error: 'A valid HTTP or HTTPS URL is required.' });
      }
      try {
        await resolvePublicHttpUrl(url.trim());
      } catch (validationError) {
        return res.status(400).json({ error: validationError.message });
      }
      endpoint.url = url.trim();
    }

    if (subscribedEvents !== undefined) {
      if (
        !Array.isArray(subscribedEvents) ||
        subscribedEvents.length === 0 ||
        !subscribedEvents.every((e) => typeof e === 'string' && e.trim().length > 0)
      ) {
        return res.status(400).json({
          error: 'subscribedEvents must be a non-empty array of event type strings.',
        });
      }
      endpoint.subscribedEvents = subscribedEvents.map((e) => e.trim());
    }

    if (enabled !== undefined) {
      if (typeof enabled !== 'boolean') {
        return res.status(400).json({ error: 'enabled must be a boolean value.' });
      }
      endpoint.enabled = enabled;
    }

    await endpoint.save();

    return res.status(200).json({
      message: 'Endpoint updated successfully.',
      endpoint: {
        id: endpoint._id,
        name: endpoint.name,
        url: endpoint.url,
        subscribedEvents: endpoint.subscribedEvents,
        enabled: endpoint.enabled,
        workspaceId: endpoint.workspaceId,
        updatedAt: endpoint.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete an endpoint (scoped to workspace).
 * DELETE /api/endpoints/:id
 */
export const deleteEndpoint = async (req, res, next) => {
  try {
    const { id } = req.params;
    const workspaceId = req.user?.workspaceId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(404).json({ error: 'Endpoint not found.' });
    }

    const deleted = await Endpoint.findOneAndDelete({ _id: id, workspaceId });

    if (!deleted) {
      return res.status(404).json({ error: 'Endpoint not found.' });
    }

    return res.status(200).json({
      message: 'Endpoint deleted successfully.',
    });
  } catch (error) {
    next(error);
  }
};

export default {
  createEndpoint,
  listEndpoints,
  getEndpoint,
  updateEndpoint,
  deleteEndpoint,
};
