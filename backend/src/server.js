import http from 'http';
import config from './config/env.js';
import logger from './config/logger.js';
import { connectDatabase, disconnectDatabase, getDatabaseStatus } from './config/db.js';
import { initSocketServer } from './sockets/socketManager.js';
import { initJobQueue } from './jobs/scanQueue.js';
import { initWebsiteMonitorScheduler } from './services/websiteMonitoringService.js';
import { createApp } from './app.js';

async function startServer() {
  await connectDatabase();
  initJobQueue();
  initWebsiteMonitorScheduler();
  const dbStatus = getDatabaseStatus();

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  httpServer.listen(config.port, config.host, () => {
    logger.info(
      {
        host: config.host,
        port: config.port,
        env: config.env,
        databaseMode: dbStatus.mode,
        frontendUrl: config.frontendUrl,
        aiServiceUrl: config.aiServiceUrl,
      },
      'AI Website Detector Backend started'
    );
    console.log(
      `\n[AI Website Detector] Backend API: http://localhost:${config.port}/api/v1 | Docs: http://localhost:${config.port}/api/docs | DB: ${dbStatus.mode} | Frontend UI: ${config.frontendUrl}/\n`
    );
  });

  const gracefulShutdown = async (signal) => {
    logger.info({ signal }, 'Received shutdown signal; closing server...');
    httpServer.close(async () => {
      await disconnectDatabase();
      logger.info('Graceful shutdown complete');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer().catch((err) => {
  logger.error({ error: err.message, stack: err.stack }, 'Failed to start backend server');
  process.exit(1);
});
