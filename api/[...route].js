const app = require('../server/app');

module.exports = (request, response) => {
  if (request.url && !request.url.startsWith('/api/')) {
    request.url = `/api${request.url.startsWith('/') ? '' : '/'}${request.url}`;
  }
  return app(request, response);
};
