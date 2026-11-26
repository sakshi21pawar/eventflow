import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

/**
 * JWT Authentication Middleware
 * Protects dashboard / management routes.
 * Expects 'Authorization: Bearer <token>' header.
 */
export const authJwt = (req, res, next) => {
  const authHeader = req.headers.authorization || req.headers.Authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Access denied. Missing or malformed Bearer token.',
    });
  }

  // Safely extract token, stripping any leading/trailing whitespace
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (!token) {
    return res.status(401).json({
      error: 'Access denied. Token is missing after Bearer prefix.',
    });
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      error: 'Invalid or expired token.',
    });
  }
};

export default authJwt;
