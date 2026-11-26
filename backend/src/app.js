import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.routes.js';
import apiKeyRoutes from './routes/apiKey.routes.js';
import endpointRoutes from './routes/endpoint.routes.js';
import eventRoutes from './routes/event.routes.js';
import deliveryRoutes from './routes/delivery.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';

const app = express();

// Enable CORS for local development
app.use(cors());

// Parse incoming JSON request bodies
app.use(express.json());

// Base health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'eventflow-backend',
    timestamp: new Date().toISOString(),
  });
});

// Mount modular routes
app.use('/api/auth', authRoutes);
app.use('/api/keys', apiKeyRoutes);
app.use('/api/endpoints', endpointRoutes);
app.use('/api/v1/events', eventRoutes);
app.use('/api/deliveries', deliveryRoutes);
app.use('/api/dashboard', dashboardRoutes);

// 404 Not Found handler
app.use((req, res) => {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Centralized error handling middleware
app.use((err, req, res, next) => {
  console.error('[Error Handler]', err.stack || err.message || err);
  const status = err.statusCode || err.status || 500;
  res.status(status).json({
    error: err.message || 'Internal server error',
  });
});

export default app;
