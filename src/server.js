require('dotenv').config();
const { createApp } = require('./app');
const { runMigrations } = require('./db/migrate');
const logger = require('./utils/logger');

const PORT = Number(process.env.PORT || 3000);

async function start() {
  await runMigrations();
  const app = createApp();
  app.listen(PORT, () => {
    logger.info({ port: PORT }, `Academic Management Platform running at http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  logger.error({ err }, 'Failed to start server');
  process.exit(1);
});
