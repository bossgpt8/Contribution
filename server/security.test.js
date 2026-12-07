const test = require('node:test');
const assert = require('node:assert/strict');
const {
  passwordsMatch,
  signPayload,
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

test('password comparison rejects mismatched values', () => {
  assert.equal(passwordsMatch('same', 'same'), true);
  assert.equal(passwordsMatch('wrong', 'same'), false);
  assert.equal(passwordsMatch(undefined, 'same'), false);
});
