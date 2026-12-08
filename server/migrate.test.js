const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { applyMigrations } = require('./migrate');

function makeClient({ versions = [], existingTables = [] } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('SELECT version FROM _jummy_schema_migrations')) {
        return { rows: versions.map((version) => ({ version })), rowCount: versions.length };
      }
      if (sql.includes('FROM information_schema.tables')) {
        return { rows: existingTables.map((table_name) => ({ table_name })), rowCount: existingTables.length };
      }
      return { rows: [], rowCount: 1 };
    },
  };
}

const schema = 'CREATE TABLE rounds (id UUID PRIMARY KEY);';
const pauseMigration = 'ALTER TABLE rounds ADD COLUMN IF NOT EXISTS is_paused BOOLEAN NOT NULL DEFAULT FALSE;';

test('upgrades a version 1 database with the additive pause migration', async () => {
  const client = makeClient({ versions: [1] });

  const latestVersion = await applyMigrations(client, { schema, pauseMigration });

  assert.equal(latestVersion, 2);
  assert.ok(client.calls.some((call) => call.sql === pauseMigration));
  assert.ok(client.calls.some((call) => call.sql.includes('VALUES (2)')));
  assert.ok(!client.calls.some((call) => call.sql === schema));
});

test('creates a fresh schema and records both migration versions', async () => {
  const client = makeClient();

  const latestVersion = await applyMigrations(client, { schema, pauseMigration });

  assert.equal(latestVersion, 2);
  assert.ok(client.calls.some((call) => call.sql === schema));
  assert.ok(client.calls.some((call) => call.sql === pauseMigration));
  assert.ok(client.calls.some((call) => call.sql.includes('VALUES (1)')));
  assert.ok(client.calls.some((call) => call.sql.includes('VALUES (2)')));
});

test('does not change an existing untracked database schema', async () => {
  const client = makeClient({ existingTables: ['rounds'] });

  await assert.rejects(
    applyMigrations(client, { schema, pauseMigration }),
    /without a migration record/,
  );
  assert.ok(!client.calls.some((call) => call.sql === schema));
  assert.ok(!client.calls.some((call) => call.sql === pauseMigration));
});

test('pause migration only adds a default-false flag', async () => {
  const migration = await fs.readFile(
    path.join(__dirname, '..', 'db', 'migrations', '002_pause_rounds.sql'),
    'utf8',
  );
  assert.match(migration, /ADD COLUMN IF NOT EXISTS is_paused BOOLEAN NOT NULL DEFAULT FALSE/i);
});
