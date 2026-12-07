const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');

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
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `CREATE TABLE IF NOT EXISTS _jummy_schema_migrations (
           version INTEGER PRIMARY KEY,
           applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
         )`,
      );
      const applied = await client.query(
        'SELECT 1 FROM _jummy_schema_migrations WHERE version = 1',
      );
      if (applied.rowCount > 0) {
        await client.query('COMMIT');
        console.log('Database schema version 1 is already applied.');
        return;
      }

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
      await client.query(
        'INSERT INTO _jummy_schema_migrations (version) VALUES (1)',
      );
      await client.query('COMMIT');
      console.log('Database schema version 1 is ready.');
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

main().catch((error) => {
  console.error(`Database setup failed: ${error.message}`);
  process.exitCode = 1;
});
