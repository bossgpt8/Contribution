const test = require('node:test');
const assert = require('node:assert/strict');
const { permanentlyDeleteArchivedRound } = require('./round-deletion');

const roundId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function createClient({ round, notifications = [], counts } = {}) {
  const queries = [];
  return {
    queries,
    async query(sql, values = []) {
      const normalizedSql = sql.replace(/\s+/g, ' ').trim();
      queries.push({ sql: normalizedSql, values });

      if (normalizedSql.startsWith('SELECT id, name, is_active AS "isActive"')) {
        return { rows: round ? [round] : [] };
      }
      if (normalizedSql.startsWith('SELECT notification.id, notification.status')) {
        return { rows: notifications };
      }
      if (normalizedSql.startsWith('SELECT (SELECT COUNT(*) FROM boxes')) {
        return { rows: [counts || { boxCount: '0', pickCount: '0', notificationCount: '0' }] };
      }
      if (normalizedSql.startsWith('DELETE FROM rounds')) return { rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
  };
}

test('permanently deletes an archived round in dependency-safe order and audits it', async () => {
  const client = createClient({
    round: { id: roundId, name: 'Completed round', isActive: false },
    notifications: [
      { id: 'sent-notification', status: 'sent' },
      { id: 'pending-notification', status: 'pending' },
    ],
    counts: { boxCount: '13', pickCount: '4', notificationCount: '4' },
  });

  const result = await permanentlyDeleteArchivedRound(client, roundId);
  const sql = client.queries.map((query) => query.sql);

  assert.deepEqual(result, {
    round: { id: roundId, name: 'Completed round' },
    counts: { boxCount: 13, pickCount: 4, notificationCount: 4 },
  });
  assert.ok(sql.indexOf('UPDATE boxes SET current_pick_id = NULL WHERE round_id = $1')
    < sql.indexOf('DELETE FROM picks WHERE round_id = $1'));
  assert.ok(sql.indexOf('DELETE FROM notification_outbox')
    < sql.indexOf('DELETE FROM picks WHERE round_id = $1'));
  assert.ok(sql.indexOf('DELETE FROM picks WHERE round_id = $1')
    < sql.indexOf('DELETE FROM boxes WHERE round_id = $1'));
  assert.ok(sql.indexOf('DELETE FROM boxes WHERE round_id = $1')
    < sql.indexOf('DELETE FROM rounds WHERE id = $1 AND is_active = FALSE'));
  assert.match(sql.at(-1), /INSERT INTO audit_log/);
  assert.equal(client.queries.at(-1).values[1], JSON.stringify({
    name: 'Completed round',
    archived: true,
    boxCount: 13,
    pickCount: 4,
    notificationCount: 4,
  }));
});

test('does not delete an active round', async () => {
  const client = createClient({
    round: { id: roundId, name: 'Active round', isActive: true },
  });

  const result = await permanentlyDeleteArchivedRound(client, roundId);
  assert.deepEqual(result, { error: 'ROUND_MUST_BE_ARCHIVED' });
  assert.equal(client.queries.length, 1);
});

test('reports a missing archived round without deleting anything', async () => {
  const client = createClient({ round: null });

  const result = await permanentlyDeleteArchivedRound(client, roundId);
  assert.deepEqual(result, { error: 'ROUND_NOT_FOUND' });
  assert.equal(client.queries.length, 1);
});

test('does not delete a round while a notification is being sent', async () => {
  const client = createClient({
    round: { id: roundId, name: 'Completed round', isActive: false },
    notifications: [{ id: 'notification-id', status: 'sending' }],
  });

  const result = await permanentlyDeleteArchivedRound(client, roundId);
  assert.deepEqual(result, { error: 'ROUND_NOTIFICATIONS_IN_PROGRESS' });
  assert.equal(client.queries.some(({ sql }) => sql.startsWith('DELETE FROM')), false);
});
