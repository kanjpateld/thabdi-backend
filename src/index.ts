import { createApp } from './app';
import { env } from './config/env';
import { sequelize } from './db/sequelize';
import { logger } from './lib/logger';
import './models';

async function main() {
  await sequelize.authenticate();
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(`API ready on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    server.close();
    await sequelize.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error(err, 'Failed to start server');
  process.exit(1);
});
