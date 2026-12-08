function mapActiveBoxesResponse(rows) {
  if (!rows.length || !rows[0].round_id) {
    return {
      round: null,
      boxes: [],
      pickedCount: 0,
      totalCount: 0,
      myPick: null,
    };
  }

  const {
    round_id: roundId,
    round_name: roundName,
    is_paused: isPaused,
  } = rows[0];
  const round = { id: roundId, name: roundName, isPaused: Boolean(isPaused) };
  if (round.isPaused) {
    return {
      round,
      boxes: [],
      pickedCount: 0,
      totalCount: 0,
      myPick: null,
    };
  }

  const boxes = rows
    .filter((row) => row.box_id)
    .map((row) => ({ id: row.box_id, claimed: row.claimed }));
  const visitorPick = rows.find((row) => row.pick_id);
  const myPick = visitorPick
    ? {
        id: visitorPick.pick_id,
        box_id: visitorPick.pick_box_id,
        number: visitorPick.pick_number,
        claimer_name: visitorPick.pick_name,
        picked_at: visitorPick.picked_at,
        round_name: roundName,
      }
    : null;

  return {
    round,
    boxes,
    pickedCount: boxes.filter((box) => box.claimed).length,
    totalCount: boxes.length,
    myPick,
  };
}

module.exports = { mapActiveBoxesResponse };
