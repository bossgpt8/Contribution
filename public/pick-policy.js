const pickPolicy = Object.freeze({
  canOpenClaimForm(box, existingPick) {
    return !box.claimed && !existingPick;
  },
  isLockedForVisitor(box, existingPick, isMine) {
    return Boolean(existingPick) && !isMine && !box.claimed;
  },
  pickLimitMessage(pick) {
    return `You already picked number ${pick.number}. You can't pick another until this round ends.`;
  },
});

if (typeof module !== 'undefined' && module.exports) {
  module.exports = pickPolicy;
} else {
  window.PickPolicy = pickPolicy;
}
