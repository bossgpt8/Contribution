const app = require('./app');
const { normalizeVercelRequestUrl } = require('./vercel-routing');

function createVercelHandler(basePath = '/api', options = {}) {
  return (request, response) => {
    normalizeVercelRequestUrl(request, basePath, options);
    return app(request, response);
  };
}

module.exports = { createVercelHandler };
