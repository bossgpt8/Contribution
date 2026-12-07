const { createVercelHandler } = require('../../server/vercel-api');

module.exports = createVercelHandler('/api/cron/notifications', { exact: true });
