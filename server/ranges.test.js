const test = require('node:test');
const assert = require('node:assert/strict');
const { createNumberRange, secureShuffle } = require('./ranges');

test('creates an inclusive range and skips requested numbers', () => {
  assert.deepEqual(createNumberRange(6, 10, '7, 9'), [6, 8, 10]);
});

test('rejects ranges over the configured limit', () => {
  assert.throws(() => createNumberRange(1, 201), /at most 200/);
});

test('rejects skipped numbers outside the range', () => {
  assert.throws(() => createNumberRange(4, 8, '13'), /inside the selected range/);
});

test('rejects ranges with no numbers remaining', () => {
  assert.throws(() => createNumberRange(3, 4, '3,4'), /no numbers after skips/);
});

test('shuffling preserves every value exactly once', () => {
  const input = [3, 6, 10, 15, 18];
  const shuffled = secureShuffle(input);
  assert.deepEqual([...shuffled].sort((a, b) => a - b), input);
  assert.deepEqual(input, [3, 6, 10, 15, 18]);
});
