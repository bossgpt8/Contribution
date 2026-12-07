async function permanentlyDeleteArchivedRound(client, roundId) {
  const roundResult = await client.query(
    `SELECT id, name, is_active AS "isActive"
     FROM rounds
     WHERE id = $1
     FOR UPDATE`,
    [roundId],
  );
  const round = roundResult.rows[0];
  if (!round) return { error: 'ROUND_NOT_FOUND' };
  if (round.isActive) return { error: 'ROUND_MUST_BE_ARCHIVED' };

  // Lock picks before boxes to match the pick-release transaction's lock order.
  await client.query('SELECT id FROM picks WHERE round_id = $1 FOR UPDATE', [roundId]);
  await client.query('SELECT id FROM boxes WHERE round_id = $1 FOR UPDATE', [roundId]);

  const notificationsResult = await client.query(
    `SELECT notification.id, notification.status
     FROM notification_outbox AS notification
     JOIN picks AS pick ON pick.id = notification.pick_id
     WHERE pick.round_id = $1
     FOR UPDATE OF notification`,
    [roundId],
  );
  if (notificationsResult.rows.some((notification) => notification.status === 'sending')) {
    return { error: 'ROUND_NOTIFICATIONS_IN_PROGRESS' };
  }

  const countsResult = await client.query(
    `SELECT
       (SELECT COUNT(*) FROM boxes WHERE round_id = $1) AS "boxCount",
       (SELECT COUNT(*) FROM picks WHERE round_id = $1) AS "pickCount",
       (SELECT COUNT(*)
        FROM notification_outbox AS notification
        JOIN picks AS pick ON pick.id = notification.pick_id
        WHERE pick.round_id = $1) AS "notificationCount"`,
    [roundId],
  );
  const counts = Object.fromEntries(
    Object.entries(countsResult.rows[0] || {}).map(([key, value]) => [key, Number(value)]),
  );

  // Break the boxes ↔ picks reference cycle, then remove dependent rows.
  await client.query('UPDATE boxes SET current_pick_id = NULL WHERE round_id = $1', [roundId]);
  await client.query(
    `DELETE FROM notification_outbox
     WHERE pick_id IN (SELECT id FROM picks WHERE round_id = $1)`,
    [roundId],
  );
  await client.query('DELETE FROM picks WHERE round_id = $1', [roundId]);
  await client.query('DELETE FROM boxes WHERE round_id = $1', [roundId]);
  const deletedRound = await client.query(
    'DELETE FROM rounds WHERE id = $1 AND is_active = FALSE',
    [roundId],
  );
  if (!deletedRound.rowCount) return { error: 'ROUND_NOT_FOUND' };

  await client.query(
    `INSERT INTO audit_log (actor_type, action, subject_id, before_data, after_data)
     VALUES ('admin', 'round_deleted', $1, $2::jsonb, $3::jsonb)`,
    [
      round.id,
      JSON.stringify({ name: round.name, archived: true, ...counts }),
      JSON.stringify({ deleted: true, permanent: true }),
    ],
  );

  return { round: { id: round.id, name: round.name }, counts };
}

module.exports = { permanentlyDeleteArchivedRound };
