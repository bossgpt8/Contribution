const test = require('node:test');
const assert = require('node:assert/strict');
const { mapActiveBoxesResponse } = require('./box-response');

test('returns the empty-board response when there is no active round', () => {
  assert.deepEqual(mapActiveBoxesResponse([]), {
    round: null,
    boxes: [],
    pickedCount: 0,
    totalCount: 0,
    myPick: null,
  });
});

test('maps boxes and the visitor pick without exposing other names', () => {
  const pickedAt = '2026-12-07T12:00:00.000Z';
  const response = mapActiveBoxesResponse([
    {
      round_id: 'round-id',
      round_name: 'December round',
      box_id: 'box-1',
      claimed: false,
      pick_id: 'pick-1',
      pick_box_id: 'box-2',
      pick_number: 12,
      pick_name: 'Visitor',
      picked_at: pickedAt,
    },
    {
      round_id: 'round-id',
      round_name: 'December round',
      box_id: 'box-2',
      claimed: true,
      pick_id: 'pick-1',
      pick_box_id: 'box-2',
      pick_number: 12,
      pick_name: 'Visitor',
      picked_at: pickedAt,
      other_name: 'Must not be returned',
    },
  ]);

  assert.deepEqual(response, {
    round: { id: 'round-id', name: 'December round', isPaused: false },
    boxes: [
      { id: 'box-1', claimed: false },
      { id: 'box-2', claimed: true },
    ],
    pickedCount: 1,
    totalCount: 2,
    myPick: {
      id: 'pick-1',
      box_id: 'box-2',
      number: 12,
      claimer_name: 'Visitor',
      picked_at: pickedAt,
      round_name: 'December round',
    },
  });
});

test('hides the public boxes and visitor pick while a round is paused', () => {
  const response = mapActiveBoxesResponse([
    {
      round_id: 'round-id',
      round_name: 'December round',
      is_paused: true,
      box_id: 'box-1',
      claimed: true,
      pick_id: 'pick-1',
      pick_box_id: 'box-1',
      pick_number: 12,
      pick_name: 'Visitor',
      picked_at: '2026-12-07T12:00:00.000Z',
    },
  ]);

  assert.deepEqual(response, {
    round: { id: 'round-id', name: 'December round', isPaused: true },
    boxes: [],
    pickedCount: 0,
    totalCount: 0,
    myPick: null,
  });
});
