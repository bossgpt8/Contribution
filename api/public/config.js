const { createVercelHandler } = require('../../server/vercel-api');

module.exports = createVercelHandler('/api/public/config', { exact: true });
