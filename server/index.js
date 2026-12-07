const app = require('./app');
const { pool } = require('./db');
const { processNotificationQueue } = require('./notifications');

const port = Number(process.env.PORT || 5000);
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Contribution app listening on port ${port}.`);
  if (!process.env.NEON_DATABASE_URL) {
    console.warn('NEON_DATABASE_URL is missing. Data routes will return a setup error.');
  }
  if (process.env.NEON_DATABASE_URL && process.env.BOT_URL && process.env.BOT_SECRET) {
    processNotificationQueue().catch((error) => {
      console.error('Notification worker startup check failed:', error.message);
    });
    const worker = setInterval(() => {
      processNotificationQueue().catch((error) => {
        console.error('Notification worker failed:', error.message);
      });
    }, 30_000);
    worker.unref();
  }
});

async function shutdown() {
  server.close(async () => {
    if (pool) await pool.end().catch(() => {});
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
