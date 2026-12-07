const { Pool } = require('pg');

const connectionString = process.env.NEON_DATABASE_URL;

const pool = connectionString
  ? new Pool({
      connectionString,
      ssl: process.env.NEON_DATABASE_SSL === 'disable'
        ? false
        : { rejectUnauthorized: true },
      max: Number(process.env.PG_POOL_MAX || 5),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
    })
  : null;

if (pool) {
  pool.on('error', (error) => {
    console.error('Unexpected Neon connection error:', error.message);
  });
}

async function withTransaction(callback) {
  if (!pool) {
    const error = new Error('NEON_DATABASE_URL is not configured.');
    error.code = 'DATABASE_NOT_CONFIGURED';
    throw error;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function pingDatabase() {
  if (!pool) return false;
  await pool.query('SELECT 1');
  return true;
}

module.exports = { pool, withTransaction, pingDatabase };
