const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createNumberEntries,
  createNumberRange,
  missingNumberEntries,
  secureShuffle,
} = require('./ranges');

test('creates an inclusive range and skips requested numbers', () => {
  assert.deepEqual(createNumberRange(6, 10, '7, 9'), [6, 8, 10]);
});

test('rejects ranges over the configured limit', () => {
  assert.throws(() => createNumberRange(1, 101), /from 1 to 100/);
});

test('creates the requested number of separate occurrences for each number', () => {
  assert.deepEqual(createNumberEntries(1, 3, '', 2), [
    { number: 1, occurrence: 1 },
    { number: 1, occurrence: 2 },
    { number: 2, occurrence: 1 },
    { number: 2, occurrence: 2 },
    { number: 3, occurrence: 1 },
    { number: 3, occurrence: 2 },
  ]);
});

test('skipped numbers are excluded from every repeated copy', () => {
  assert.deepEqual(createNumberEntries(1, 3, '2', 3), [
    { number: 1, occurrence: 1 },
    { number: 1, occurrence: 2 },
    { number: 1, occurrence: 3 },
    { number: 3, occurrence: 1 },
    { number: 3, occurrence: 2 },
    { number: 3, occurrence: 3 },
  ]);
});

test('rejects repeat counts outside 1 to 20', () => {
  assert.throws(() => createNumberEntries(1, 2, '', 0), /from 1 to 20/);
  assert.throws(() => createNumberEntries(1, 2, '', 21), /from 1 to 20/);
});

test('adding to a round only fills copies that are not already present', () => {
  const requested = createNumberEntries(1, 2, '', 3);
  const missing = missingNumberEntries(requested, [
    { number: 1, occurrence: 1 },
    { number: 2, occurrence: 1 },
    { number: 2, occurrence: 2 },
  ]);

  assert.deepEqual(missing, [
    { number: 1, occurrence: 2 },
    { number: 1, occurrence: 3 },
    { number: 2, occurrence: 3 },
  ]);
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
