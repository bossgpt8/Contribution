const { randomInt } = require('node:crypto');

const MAX_RANGE_SIZE = 100;
const MAX_REPEAT_COUNT = 20;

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
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to > MAX_RANGE_SIZE) {
    throw new Error(`Choose a valid number range from 1 to ${MAX_RANGE_SIZE}.`);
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

function createNumberEntries(fromValue, toValue, skippedValue, repeatCountValue = 1) {
  const repeatCount = Number(repeatCountValue);
  if (!Number.isInteger(repeatCount) || repeatCount < 1 || repeatCount > MAX_REPEAT_COUNT) {
    throw new Error(`Repeat count must be a whole number from 1 to ${MAX_REPEAT_COUNT}.`);
  }

  return createNumberRange(fromValue, toValue, skippedValue)
    .flatMap((number) => Array.from({ length: repeatCount }, (_, index) => ({
      number,
      occurrence: index + 1,
    })));
}

function missingNumberEntries(requestedEntries, existingRows) {
  const existingOccurrences = new Map();
  for (const row of existingRows) {
    const occurrences = existingOccurrences.get(row.number) || new Set();
    occurrences.add(row.occurrence);
    existingOccurrences.set(row.number, occurrences);
  }
  return requestedEntries.filter(({ number, occurrence }) => (
    !existingOccurrences.get(number)?.has(occurrence)
  ));
}

function secureShuffle(values) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

module.exports = {
  MAX_RANGE_SIZE,
  MAX_REPEAT_COUNT,
  createNumberEntries,
  createNumberRange,
  missingNumberEntries,
  secureShuffle,
};
