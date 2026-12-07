const { createVercelHandler } = require('../../../server/vercel-api');

module.exports = createVercelHandler('/api/admin/boxes/range', { exact: true });
