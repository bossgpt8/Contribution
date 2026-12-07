const { pool } = require('./db');

const MAX_ATTEMPTS = 8;

function botConfiguration() {
  const recipient = String(process.env.ADMIN_WHATSAPP_NUMBER || '').replace(/[^\d]/g, '');
  if (!process.env.BOT_URL || !process.env.BOT_SECRET || recipient.length < 8 || recipient.length > 15) return null;
  let endpoint;
  try {
    endpoint = new URL(process.env.BOT_URL);
  } catch {
    return null;
  }
  if (process.env.NODE_ENV === 'production' && endpoint.protocol !== 'https:') return null;
  if (!['https:', 'http:'].includes(endpoint.protocol)) return null;
  return { endpoint: endpoint.toString(), secret: process.env.BOT_SECRET, recipient };
}

async function processNotificationQueue(batchSize = 10) {
  const configuration = botConfiguration();
  if (!pool || !configuration) {
    return { processed: 0, configured: Boolean(pool && configuration) };
  }

  const claimed = await pool.query(
    `WITH due AS (
       SELECT id
       FROM notification_outbox
       WHERE (
         (status = 'pending' AND next_attempt_at <= NOW())
         OR (status = 'sending' AND locked_at < NOW() - INTERVAL '5 minutes')
       )
       ORDER BY created_at
       LIMIT $1
       FOR UPDATE SKIP LOCKED
     )
     UPDATE notification_outbox AS outbox
     SET status = 'sending', locked_at = NOW()
     FROM due
     WHERE outbox.id = due.id
     RETURNING outbox.id, outbox.payload, outbox.attempts`,
    [batchSize],
  );

  let processed = 0;
  for (const item of claimed.rows) {
    try {
      const response = await fetch(configuration.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${configuration.secret}`,
        },
        body: JSON.stringify({
          ...item.payload,
          recipient: item.payload.recipient || configuration.recipient,
        }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) {
        throw new Error(`Notification endpoint returned HTTP ${response.status}.`);
      }
      await pool.query(
        `UPDATE notification_outbox
         SET status = 'sent', sent_at = NOW(), locked_at = NULL, last_error = NULL
         WHERE id = $1`,
        [item.id],
      );
    } catch (error) {
      const attempts = item.attempts + 1;
      const status = attempts >= MAX_ATTEMPTS ? 'failed' : 'pending';
      const delaySeconds = Math.min(30 * (2 ** Math.min(attempts, 7)), 3_600);
      await pool.query(
        `UPDATE notification_outbox
         SET status = $2,
             attempts = $3,
             next_attempt_at = NOW() + ($4 * INTERVAL '1 second'),
             locked_at = NULL,
             last_error = $5
         WHERE id = $1`,
        [item.id, status, attempts, delaySeconds, String(error.message || error).slice(0, 500)],
      );
    }
    processed += 1;
  }

  return { processed, configured: true };
}

module.exports = { processNotificationQueue };
