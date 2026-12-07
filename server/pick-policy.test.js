const test = require('node:test');
const assert = require('node:assert/strict');
const pickPolicy = require('../public/pick-policy');

test('an available box opens the claim form before this visitor has picked', () => {
  assert.equal(pickPolicy.canOpenClaimForm({ claimed: false }, null), true);
});

test('a visitor with a pick cannot open another available box', () => {
  const pick = { number: 14 };
  const otherBox = { claimed: false };

  assert.equal(pickPolicy.canOpenClaimForm(otherBox, pick), false);
  assert.equal(pickPolicy.isLockedForVisitor(otherBox, pick, false), true);
  assert.match(pickPolicy.pickLimitMessage(pick), /number 14/);
});

test('the visitor can still open the box they already picked', () => {
  const ownBox = { claimed: true };
  const pick = { number: 14 };

  assert.equal(pickPolicy.isLockedForVisitor(ownBox, pick, true), false);
});
