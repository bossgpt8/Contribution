const { randomInt } = require('node:crypto');

const MAX_RANGE_SIZE = 200;

function parseSkippedNumbers(value, from, to) {
  if (value === undefined || value === null || value === '') return new Set();
  const values = Array.isArray(value)
    ? value
    : String(value).split(',');
  const skipped = new Set();

  for (const raw of values) {
    const number = Number(String(raw).trim());
    if (!Number.isInteger(number) || number < from || number > to) {
      throw new Error('Skipped numbers must be whole numbers inside the selected range.');
    }
    skipped.add(number);
  }
  return skipped;
}

function createNumberRange(fromValue, toValue, skippedValue) {
  const from = Number(fromValue);
  const to = Number(toValue);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) {
    throw new Error('Enter a valid range of positive whole numbers.');
  }
  if (to - from + 1 > MAX_RANGE_SIZE) {
    throw new Error(`A round can contain at most ${MAX_RANGE_SIZE} numbers.`);
  }

  const skipped = parseSkippedNumbers(skippedValue, from, to);
  const numbers = [];
  for (let number = from; number <= to; number += 1) {
    if (!skipped.has(number)) numbers.push(number);
  }
  if (numbers.length === 0) throw new Error('The range has no numbers after skips.');
  return numbers;
}

function secureShuffle(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

module.exports = { MAX_RANGE_SIZE, createNumberRange, secureShuffle };
