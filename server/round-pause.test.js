const test = require('node:test');
const assert = require('node:assert/strict');
const { assertRoundNotPaused, setRoundPaused } = require('./round-pause');

function makeClient(current) {
  const calls = [];
  return {
    calls,
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('FROM rounds AS r')) {
        return { rows: current ? [current] : [], rowCount: current ? 1 : 0 };
      }
      return { rows: [], rowCount: 1 };
    },
  };
}

test('pauses an active round and records the state change', async () => {
  const client = makeClient({
    id: 'round-id',
    name: 'December round',
    is_active: true,
    isPaused: false,
  });

  const result = await setRoundPaused(client, 'round-id', true);

  assert.deepEqual(result, {
    round: { id: 'round-id', name: 'December round', isPaused: true },
    changed: true,
  });
  assert.ok(client.calls.some((call) => call.sql.startsWith('UPDATE rounds SET is_paused')));
  const audit = client.calls.find((call) => call.sql.includes('INSERT INTO audit_log'));
  assert.equal(audit.values[0], 'round_paused');
  assert.deepEqual(JSON.parse(audit.values[2]), { name: 'December round', isPaused: false });
  assert.deepEqual(JSON.parse(audit.values[3]), { name: 'December round', isPaused: true });
});

test('resumes an active round and records the state change', async () => {
  const client = makeClient({
    id: 'round-id',
    name: 'December round',
    is_active: true,
    isPaused: true,
  });

  const result = await setRoundPaused(client, 'round-id', false);

  assert.deepEqual(result.round, { id: 'round-id', name: 'December round', isPaused: false });
  const audit = client.calls.find((call) => call.sql.includes('INSERT INTO audit_log'));
  assert.equal(audit.values[0], 'round_resumed');
});

test('does not write another audit entry when the round is already in the requested state', async () => {
  const client = makeClient({
    id: 'round-id',
    name: 'December round',
    is_active: true,
    isPaused: true,
  });

  const result = await setRoundPaused(client, 'round-id', true);

  assert.equal(result.changed, false);
  assert.equal(client.calls.some((call) => call.sql.startsWith('UPDATE rounds SET is_paused')), false);
  assert.equal(client.calls.some((call) => call.sql.includes('INSERT INTO audit_log')), false);
});

test('refuses to pause an archived round', async () => {
  const client = makeClient({
    id: 'round-id',
    name: 'December round',
    is_active: false,
    isPaused: false,
  });

  assert.deepEqual(await setRoundPaused(client, 'round-id', true), { error: 'ROUND_NOT_ACTIVE' });
  assert.equal(client.calls.length, 1);
});

test('reports a missing round without changing anything', async () => {
  const client = makeClient(null);

  assert.deepEqual(await setRoundPaused(client, 'round-id', true), { error: 'ROUND_NOT_FOUND' });
  assert.equal(client.calls.length, 1);
});

test('blocks claims while a round is paused', () => {
  assert.throws(
    () => assertRoundNotPaused({ is_paused: true }),
    (error) => error.code === 'ROUND_PAUSED' && error.status === 409,
  );
  assert.doesNotThrow(() => assertRoundNotPaused({ is_paused: false }));
});
