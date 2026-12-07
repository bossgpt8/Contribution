const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeVercelRequestUrl } = require('./vercel-routing');

test('normalizes a top-level API path and preserves its query string', () => {
  const request = { url: '/boxes?round=active' };
  normalizeVercelRequestUrl(request, '/api');
  assert.equal(request.url, '/api/boxes?round=active');
});

test('normalizes a nested admin path relative to its Vercel function', () => {
  const request = { url: '/admin/session?from=login' };
  normalizeVercelRequestUrl(request, '/api/admin');
  assert.equal(request.url, '/api/admin/session?from=login');
});

test('normalizes a nested admin path relative to the final route segment', () => {
  const request = { url: '/session' };
  normalizeVercelRequestUrl(request, '/api/admin');
  assert.equal(request.url, '/api/admin/session');
});

test('normalizes deeper resource routes relative to a nested Vercel function', () => {
  const request = { url: '/rounds/round-id/restore?source=history' };
  normalizeVercelRequestUrl(request, '/api/admin/rounds');
  assert.equal(request.url, '/api/admin/rounds/round-id/restore?source=history');
});

test('normalizes an exact nested endpoint and preserves its query string', () => {
  const request = { url: '/config?source=public' };
  normalizeVercelRequestUrl(request, '/api/public/config', { exact: true });
  assert.equal(request.url, '/api/public/config?source=public');
});

test('does not rewrite an already normalized API path', () => {
  const request = { url: '/api/admin/session' };
  normalizeVercelRequestUrl(request, '/api/admin');
  assert.equal(request.url, '/api/admin/session');
});
