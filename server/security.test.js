const test = require('node:test');
const assert = require('node:assert/strict');
const {
  passwordsMatch,
  signPayload,
  VISITOR_COOKIE,
  visitorSession,
  verifyToken,
} = require('./security');

test('signed session tokens can be verified for their expected type', () => {
  process.env.SESSION_SECRET = 'test-only-session-secret';
  const token = signPayload({
    type: 'admin',
    exp: Math.floor(Date.now() / 1000) + 60,
  });
  assert.equal(verifyToken(token, 'admin')?.type, 'admin');
  assert.equal(verifyToken(token, 'visitor'), null);
});

test('expired and modified session tokens are rejected', () => {
  process.env.SESSION_SECRET = 'test-only-session-secret';
  const expired = signPayload({
    type: 'admin',
    exp: Math.floor(Date.now() / 1000) - 1,
  });
  const valid = signPayload({
    type: 'admin',
    exp: Math.floor(Date.now() / 1000) + 60,
  });
  assert.equal(verifyToken(expired, 'admin'), null);
  assert.equal(verifyToken(`${valid}x`, 'admin'), null);
});

test('visitor session identity survives a refresh with a long-lived http-only cookie', () => {
  process.env.SESSION_SECRET = 'test-only-session-secret';
  let issuedCookie;
  const firstId = visitorSession(
    { headers: { cookie: '' } },
    {
      cookie(name, value, options) {
        issuedCookie = { name, value, options };
      },
    },
  );

  assert.equal(issuedCookie.name, VISITOR_COOKIE);
  assert.equal(issuedCookie.options.httpOnly, true);
  assert.equal(issuedCookie.options.sameSite, 'lax');
  assert.ok(issuedCookie.options.maxAge >= 365 * 24 * 60 * 60 * 1000);

  const refreshedId = visitorSession(
    { headers: { cookie: `${VISITOR_COOKIE}=${encodeURIComponent(issuedCookie.value)}` } },
    { cookie() { assert.fail('A valid visitor cookie should not be replaced on refresh.'); } },
  );
  assert.equal(refreshedId, firstId);
});

test('password comparison rejects mismatched values', () => {
  assert.equal(passwordsMatch('same', 'same'), true);
  assert.equal(passwordsMatch('wrong', 'same'), false);
  assert.equal(passwordsMatch(undefined, 'same'), false);
});
