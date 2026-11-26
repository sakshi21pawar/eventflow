import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import app from './app.js';

const startServer = async () => {
  try {
    // 1. Connect to MongoDB first
    await connectDB();

    // 2. Start Express server only after successful database connection
    const server = app.listen(env.PORT, () => {
      console.log(`========================================`);
      console.log(`  EventFlow API Server is running!      `);
      console.log(`  Environment: ${env.NODE_ENV}          `);
      console.log(`  Port:        ${env.PORT}              `);
      console.log(`  Health:      http://localhost:${env.PORT}/health`);
      console.log(`========================================`);
    });

    // Graceful shutdown handling
    const shutdown = async (signal) => {
      console.log(`\n[Process] Received ${signal}. Shutting down gracefully...`);
      server.close(() => {
        console.log('[Process] HTTP server closed.');
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    console.error('[Startup Error] Failed to start server:', error.message);
    process.exit(1);
  }
};

startServer();
