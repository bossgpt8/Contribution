const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SESSION_SECRET = 'test-only-session-secret';
process.env.ADMIN_PASSWORD = 'test-only-admin-password';
delete process.env.NEON_DATABASE_URL;

const app = require('./app');
let server;
let baseUrl;

test.before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('public and admin pages are served', async () => {
  const publicPage = await fetch(`${baseUrl}/`);
  const adminPage = await fetch(`${baseUrl}/admin`);
  assert.equal(publicPage.status, 200);
  const publicHtml = await publicPage.text();
  assert.match(publicHtml, /Choose your contribution number/);
  assert.match(publicHtml, /developer-contact-link/);
  assert.match(publicHtml, /https:\/\/wa\.me\/\?text=/);
  assert.match(publicHtml, /id="boxes-loading"/);
  assert.match(publicHtml, /class="loading-orbit"/);
  assert.match(publicHtml, /aria-busy="true"/);
  assert.equal(adminPage.status, 200);
  const adminHtml = await adminPage.text();
  assert.match(adminHtml, /Sign in to manage the round/);
  assert.match(adminHtml, /id="password-toggle"/);
  assert.match(adminHtml, /aria-label="Show password"/);
  assert.match(adminHtml, /data-password-icon="show"/);
  assert.match(adminHtml, /id="delete-round-button"/);
  assert.match(adminHtml, /Delete round permanently/);
  assert.match(adminHtml, /round-delete-hint/);
  assert.match(adminHtml, /class="button button-light" type="submit" data-mode="add">Add to current round/);
  assert.match(adminHtml, /class="button button-primary" type="submit" data-mode="new">Create a new round/);
  assert.match(adminHtml, /<select class="text-input" name="from" required>/);
  assert.match(adminHtml, /<select class="text-input" name="to" required>/);
  assert.match(adminHtml, /id="repeat-numbers" name="repeatNumbers" type="checkbox"/);
  assert.match(adminHtml, /id="repeat-count-field"/);
  assert.match(adminHtml, /value="20">20 times<\/option>/);
  assert.match(adminHtml, /id="range-form" novalidate/);
  assert.match(adminHtml, /id="pause-round-button"/);
  assert.match(adminHtml, /id="admin-modal"/);
  assert.match(adminHtml, /id="admin-modal-title"/);
  assert.match(adminHtml, /id="admin-modal-error" role="alert"/);
  assert.match(publicHtml, /id="paused-state"/);

  const adminScript = await fetch(`${baseUrl}/admin.js`);
  assert.equal(adminScript.status, 200);
  const adminScriptText = await adminScript.text();
  assert.match(adminScriptText, /data-delete-round/);
  assert.match(adminScriptText, /openAdminModal/);
  assert.doesNotMatch(adminScriptText, /window\.(?:alert|confirm|prompt)\s*\(/);
});

test('database-dependent public API fails explicitly while Neon is not configured', async () => {
  const response = await fetch(`${baseUrl}/api/boxes`);
  const payload = await response.json();
  assert.equal(response.status, 503);
  assert.equal(payload.error, 'DATABASE_NOT_CONFIGURED');
});

test('admin login uses a signed server-side cookie', async () => {
  const unauthenticatedBackup = await fetch(`${baseUrl}/api/admin/backup.json`);
  assert.equal(unauthenticatedBackup.status, 401);

  const badLogin = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: {
      origin: baseUrl,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ password: 'incorrect' }),
  });
  assert.equal(badLogin.status, 401);

  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: {
      origin: baseUrl,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ password: 'test-only-admin-password' }),
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get('set-cookie');
  assert.match(setCookie, /admin_session=/);

  const overview = await fetch(`${baseUrl}/api/admin/overview`, {
    headers: { cookie: setCookie.split(';')[0] },
  });
  assert.equal(overview.status, 503);
  assert.equal((await overview.json()).error, 'DATABASE_NOT_CONFIGURED');

  const roundId = '00000000-0000-4000-8000-000000000000';
  const unauthenticatedPause = await fetch(`${baseUrl}/api/admin/rounds/${roundId}`, {
    method: 'PATCH',
    headers: { origin: baseUrl, 'content-type': 'application/json' },
    body: JSON.stringify({ isPaused: true }),
  });
  assert.equal(unauthenticatedPause.status, 401);

  const invalidPause = await fetch(`${baseUrl}/api/admin/rounds/${roundId}`, {
    method: 'PATCH',
    headers: {
      cookie: setCookie.split(';')[0],
      origin: baseUrl,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ isPaused: 'yes' }),
  });
  assert.equal(invalidPause.status, 400);
  assert.equal((await invalidPause.json()).error, 'INVALID_PAUSE_STATE');

  const pauseWithoutDatabase = await fetch(`${baseUrl}/api/admin/rounds/${roundId}`, {
    method: 'PATCH',
    headers: {
      cookie: setCookie.split(';')[0],
      origin: baseUrl,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ isPaused: true }),
  });
  assert.equal(pauseWithoutDatabase.status, 503);
  assert.equal((await pauseWithoutDatabase.json()).error, 'DATABASE_NOT_CONFIGURED');

  const backup = await fetch(`${baseUrl}/api/admin/backup.json`, {
    headers: { cookie: setCookie.split(';')[0] },
  });
  assert.equal(backup.status, 503);
  assert.equal((await backup.json()).error, 'DATABASE_NOT_CONFIGURED');

  const deletionWithoutBackup = await fetch(`${baseUrl}/api/admin/rounds/${roundId}`, {
    method: 'DELETE',
    headers: {
      cookie: setCookie.split(';')[0],
      origin: baseUrl,
      'content-type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  assert.equal(deletionWithoutBackup.status, 428);
  assert.equal((await deletionWithoutBackup.json()).error, 'BACKUP_REQUIRED');

  const deletionWithBackup = await fetch(`${baseUrl}/api/admin/rounds/${roundId}`, {
    method: 'DELETE',
    headers: {
      cookie: setCookie.split(';')[0],
      origin: baseUrl,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ backupConfirmed: true }),
  });
  assert.equal(deletionWithBackup.status, 503);
  assert.equal((await deletionWithBackup.json()).error, 'DATABASE_NOT_CONFIGURED');

  const unauthenticatedRestore = await fetch(`${baseUrl}/api/admin/rounds/00000000-0000-4000-8000-000000000000/restore`, {
    method: 'POST',
    headers: { origin: baseUrl, 'content-type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(unauthenticatedRestore.status, 401);

  const unauthenticatedDelete = await fetch(`${baseUrl}/api/admin/rounds/${roundId}`, {
    method: 'DELETE',
    headers: { origin: baseUrl, 'content-type': 'application/json' },
    body: JSON.stringify({ backupConfirmed: true }),
  });
  assert.equal(unauthenticatedDelete.status, 401);
});

test('admin login explains when SESSION_SECRET is missing', async () => {
  const configuredSecret = process.env.SESSION_SECRET;
  delete process.env.SESSION_SECRET;
  try {
    const response = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: {
        origin: baseUrl,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ password: 'test-only-admin-password' }),
    });
    const payload = await response.json();
    assert.equal(response.status, 503);
    assert.equal(payload.error, 'SESSION_NOT_CONFIGURED');
    assert.match(payload.message, /SESSION_SECRET/);
  } finally {
    process.env.SESSION_SECRET = configuredSecret;
  }
});
