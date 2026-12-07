const crypto = require('node:crypto');

const ADMIN_COOKIE = 'admin_session';
const VISITOR_COOKIE = 'visitor_session';
const ADMIN_TTL_SECONDS = 8 * 60 * 60;
const VISITOR_TTL_SECONDS = 365 * 24 * 60 * 60;

function sessionSecret() {
  return process.env.SESSION_SECRET || null;
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signPayload(payload) {
  const secret = sessionSecret();
  if (!secret) {
    const error = new Error('SESSION_SECRET is not configured.');
    error.code = 'SESSION_NOT_CONFIGURED';
    throw error;
  }

  const body = encode(payload);
  const signature = crypto
    .createHmac('sha256', secret)
    .update(body)
    .digest('base64url');
  return `${body}.${signature}`;
}

function verifyToken(token, expectedType) {
  if (!token || !sessionSecret()) return null;
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra) return null;

  const expected = crypto
    .createHmac('sha256', sessionSecret())
    .update(body)
    .digest();
  let supplied;
  try {
    supplied = Buffer.from(signature, 'base64url');
  } catch {
    return null;
  }
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.type !== expectedType || !Number.isFinite(payload.exp)) return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function cookieOptions(maxAge) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: maxAge * 1000,
  };
}

function readCookies(request) {
  const header = request.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = '';
    }
  }
  return cookies;
}

function visitorSession(request, response) {
  const cookies = readCookies(request);
  const existing = verifyToken(cookies[VISITOR_COOKIE], 'visitor');
  if (existing && /^[0-9a-f-]{36}$/i.test(existing.id)) return existing.id;

  const id = crypto.randomUUID();
  const token = signPayload({
    type: 'visitor',
    id,
    exp: Math.floor(Date.now() / 1000) + VISITOR_TTL_SECONDS,
  });
  response.cookie(VISITOR_COOKIE, token, cookieOptions(VISITOR_TTL_SECONDS));
  return id;
}

function createAdminSession(response) {
  const token = signPayload({
    type: 'admin',
    exp: Math.floor(Date.now() / 1000) + ADMIN_TTL_SECONDS,
  });
  response.cookie(ADMIN_COOKIE, token, cookieOptions(ADMIN_TTL_SECONDS));
}

function clearAdminSession(response) {
  response.clearCookie(ADMIN_COOKIE, cookieOptions(0));
}

function adminSession(request) {
  return verifyToken(readCookies(request)[ADMIN_COOKIE], 'admin');
}

function requireAdmin(request, response, next) {
  const session = adminSession(request);
  if (!session) {
    return response.status(401).json({
      error: 'ADMIN_AUTH_REQUIRED',
      message: 'Sign in to continue.',
    });
  }
  request.admin = session;
  next();
}

function checkSameOrigin(request, response, next) {
  const origin = request.get('origin');
  if (origin) {
    try {
      const expectedHost = request.get('x-forwarded-host') || request.get('host');
      if (new URL(origin).host !== expectedHost) {
        return response.status(403).json({ error: 'CROSS_ORIGIN_REQUEST' });
      }
    } catch {
      return response.status(403).json({ error: 'INVALID_ORIGIN' });
    }
  }

  if (request.get('sec-fetch-site') === 'cross-site') {
    return response.status(403).json({ error: 'CROSS_ORIGIN_REQUEST' });
  }
  next();
}

function passwordsMatch(candidate, expected) {
  if (typeof candidate !== 'string' || typeof expected !== 'string') return false;
  const left = Buffer.from(candidate);
  const right = Buffer.from(expected);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

module.exports = {
  ADMIN_COOKIE,
  VISITOR_COOKIE,
  adminSession,
  checkSameOrigin,
  clearAdminSession,
  createAdminSession,
  passwordsMatch,
  requireAdmin,
  signPayload,
  visitorSession,
  verifyToken,
};
