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
const repeatMigration = 'ALTER TABLE boxes ADD COLUMN IF NOT EXISTS occurrence INTEGER NOT NULL DEFAULT 1;';

test('upgrades a version 1 database with pause and repeat migrations', async () => {
  const client = makeClient({ versions: [1] });

  const latestVersion = await applyMigrations(client, { schema, pauseMigration, repeatMigration });

  assert.equal(latestVersion, 3);
  assert.ok(client.calls.some((call) => call.sql === pauseMigration));
  assert.ok(client.calls.some((call) => call.sql === repeatMigration));
  assert.ok(client.calls.some((call) => call.sql.includes('VALUES (2)')));
  assert.ok(client.calls.some((call) => call.sql.includes('VALUES (3)')));
  assert.ok(!client.calls.some((call) => call.sql === schema));
});

test('applies only the repeat migration when the database is already at version 2', async () => {
  const client = makeClient({ versions: [1, 2] });

  const latestVersion = await applyMigrations(client, { schema, pauseMigration, repeatMigration });

  assert.equal(latestVersion, 3);
  assert.ok(!client.calls.some((call) => call.sql === pauseMigration));
  assert.ok(client.calls.some((call) => call.sql === repeatMigration));
  assert.ok(client.calls.some((call) => call.sql.includes('VALUES (3)')));
});

test('creates a fresh schema and records all migration versions', async () => {
  const client = makeClient();

  const latestVersion = await applyMigrations(client, { schema, pauseMigration, repeatMigration });

  assert.equal(latestVersion, 3);
  assert.ok(client.calls.some((call) => call.sql === schema));
  assert.ok(client.calls.some((call) => call.sql === pauseMigration));
  assert.ok(client.calls.some((call) => call.sql === repeatMigration));
  assert.ok(client.calls.some((call) => call.sql.includes('VALUES (1)')));
  assert.ok(client.calls.some((call) => call.sql.includes('VALUES (2)')));
  assert.ok(client.calls.some((call) => call.sql.includes('VALUES (3)')));
});

test('does not change an existing untracked database schema', async () => {
  const client = makeClient({ existingTables: ['rounds'] });

  await assert.rejects(
    applyMigrations(client, { schema, pauseMigration, repeatMigration }),
    /without a migration record/,
  );
  assert.ok(!client.calls.some((call) => call.sql === schema));
  assert.ok(!client.calls.some((call) => call.sql === pauseMigration));
  assert.ok(!client.calls.some((call) => call.sql === repeatMigration));
});

test('pause migration only adds a default-false flag', async () => {
  const migration = await fs.readFile(
    path.join(__dirname, '..', 'db', 'migrations', '002_pause_rounds.sql'),
    'utf8',
  );
  assert.match(migration, /ADD COLUMN IF NOT EXISTS is_paused BOOLEAN NOT NULL DEFAULT FALSE/i);
});

test('repeat migration adds copy identity and replaces number-only uniqueness', async () => {
  const migration = await fs.readFile(
    path.join(__dirname, '..', 'db', 'migrations', '003_repeat_numbers.sql'),
    'utf8',
  );
  assert.match(migration, /ADD COLUMN IF NOT EXISTS occurrence INTEGER NOT NULL DEFAULT 1/i);
  assert.match(migration, /DROP CONSTRAINT IF EXISTS boxes_round_id_number_key/i);
  assert.match(migration, /UNIQUE INDEX IF NOT EXISTS boxes_round_number_occurrence_idx/i);
});
