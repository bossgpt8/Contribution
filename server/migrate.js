const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');

async function applyMigrations(client, { schema, pauseMigration, repeatMigration }) {
  await client.query(
    `CREATE TABLE IF NOT EXISTS _jummy_schema_migrations (
       version INTEGER PRIMARY KEY,
       applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
     )`,
  );
  const applied = await client.query('SELECT version FROM _jummy_schema_migrations');
  const versions = new Set(applied.rows.map((row) => Number(row.version)));

  if (!versions.has(1)) {
    const existingTables = await client.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = current_schema()
         AND table_name = ANY($1::text[])`,
      [['rounds', 'boxes', 'picks', 'audit_log', 'notification_outbox']],
    );
    if (existingTables.rowCount > 0) {
      const names = existingTables.rows.map((row) => row.table_name).join(', ');
      throw new Error(`Found existing app tables (${names}) without a migration record. No schema changes were made.`);
    }

    await client.query(schema);
    await client.query('INSERT INTO _jummy_schema_migrations (version) VALUES (1)');
    versions.add(1);
  }

  if (!versions.has(2)) {
    await client.query(pauseMigration);
    await client.query('INSERT INTO _jummy_schema_migrations (version) VALUES (2)');
    versions.add(2);
  }

  if (!versions.has(3)) {
    await client.query(repeatMigration);
    await client.query('INSERT INTO _jummy_schema_migrations (version) VALUES (3)');
    versions.add(3);
  }

  return Math.max(...versions);
}

async function main() {
  const connectionString = process.env.NEON_DATABASE_URL;
  if (!connectionString) {
    throw new Error('NEON_DATABASE_URL is required. Add it in Replit Secrets, then run npm run db:migrate.');
  }

  const pool = new Pool({
    connectionString,
    ssl: process.env.NEON_DATABASE_SSL === 'disable'
      ? false
      : { rejectUnauthorized: true },
    connectionTimeoutMillis: 8_000,
  });

  try {
    const schema = await fs.readFile(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
    const pauseMigration = await fs.readFile(
      path.join(__dirname, '..', 'db', 'migrations', '002_pause_rounds.sql'),
      'utf8',
    );
    const repeatMigration = await fs.readFile(
      path.join(__dirname, '..', 'db', 'migrations', '003_repeat_numbers.sql'),
      'utf8',
    );
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const latestVersion = await applyMigrations(client, { schema, pauseMigration, repeatMigration });
      await client.query('COMMIT');
      console.log(`Database schema version ${latestVersion} is ready.`);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Database setup failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { applyMigrations };
