function normalizeVercelRequestUrl(request, basePath = '/api', options = {}) {
  const rawUrl = typeof request.url === 'string' ? request.url : '/';
  const queryIndex = rawUrl.indexOf('?');
  const rawPathname = queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
  const pathname = rawPathname.startsWith('/') ? rawPathname : `/${rawPathname}`;
  const query = queryIndex === -1 ? '' : rawUrl.slice(queryIndex);

  if (pathname.startsWith('/api/')) return;

  if (options.exact) {
    request.url = `${basePath}${query}`;
    return;
  }

  if (basePath === '/api') {
    request.url = `${basePath}${pathname === '/' ? '' : pathname}${query}`;
    return;
  }

  const nestedPrefix = basePath.slice('/api'.length);
  if (pathname === nestedPrefix || pathname.startsWith(`${nestedPrefix}/`)) {
    request.url = `/api${pathname}${query}`;
    return;
  }

  const prefixSegments = nestedPrefix.split('/').filter(Boolean);
  const routeSegment = prefixSegments.at(-1);
  if (routeSegment && (pathname === `/${routeSegment}` || pathname.startsWith(`/${routeSegment}/`))) {
    const parentPath = `/api/${prefixSegments.slice(0, -1).join('/')}`;
    request.url = `${parentPath}${pathname}${query}`;
    return;
  }

  request.url = `${basePath}${pathname === '/' ? '' : pathname}${query}`;
}

module.exports = { normalizeVercelRequestUrl };
