function assertRoundNotPaused(round) {
  if (round.is_paused) {
    const error = new Error('This round is temporarily paused. Please check back later.');
    error.status = 409;
    error.code = 'ROUND_PAUSED';
    throw error;
  }
}

async function setRoundPaused(client, roundId, isPaused) {
  const currentResult = await client.query(
    `SELECT r.id, r.name, r.is_active,
            COALESCE((to_jsonb(r)->>'is_paused')::boolean, FALSE) AS "isPaused"
     FROM rounds AS r WHERE r.id = $1 FOR UPDATE`,
    [roundId],
  );
  const current = currentResult.rows[0];
  if (!current) return { error: 'ROUND_NOT_FOUND' };
  if (!current.is_active) return { error: 'ROUND_NOT_ACTIVE' };

  const wasPaused = Boolean(current.isPaused);
  if (wasPaused === isPaused) {
    return {
      round: { id: current.id, name: current.name, isPaused: wasPaused },
      changed: false,
    };
  }

  await client.query('UPDATE rounds SET is_paused = $2 WHERE id = $1', [roundId, isPaused]);
  await client.query(
    `INSERT INTO audit_log (actor_type, action, subject_id, before_data, after_data)
     VALUES ('admin', $1, $2, $3::jsonb, $4::jsonb)`,
    [
      isPaused ? 'round_paused' : 'round_resumed',
      roundId,
      JSON.stringify({ name: current.name, isPaused: wasPaused }),
      JSON.stringify({ name: current.name, isPaused }),
    ],
  );

  return {
    round: { id: current.id, name: current.name, isPaused },
    changed: true,
  };
}

module.exports = { assertRoundNotPaused, setRoundPaused };
