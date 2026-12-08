const state = {
  round: null,
  boxes: [],
  myPick: null,
  config: {
    shareNumber: null,
    developerNumber: null,
  },
  selectedBoxId: null,
};
let lastBoxSnapshot = '';

const elements = {
  grid: document.getElementById('box-grid'),
  loading: document.getElementById('boxes-loading'),
  empty: document.getElementById('empty-state'),
  pausedState: document.getElementById('paused-state'),
  notice: document.getElementById('notice'),
  roundName: document.getElementById('round-name'),
  roundStatus: document.getElementById('round-status'),
  progress: document.querySelector('.progress-track'),
  progressFill: document.getElementById('progress-fill'),
  progressCopy: document.getElementById('progress-copy'),
  yourPanel: document.getElementById('your-pick-panel'),
  yourCopy: document.getElementById('your-pick-copy'),
  claimDialog: document.getElementById('claim-dialog'),
  claimForm: document.getElementById('claim-form'),
  claimName: document.getElementById('claimer-name'),
  claimError: document.getElementById('claim-error'),
  claimSubmit: document.getElementById('claim-submit'),
  revealDialog: document.getElementById('reveal-dialog'),
  revealNumber: document.getElementById('reveal-number'),
  receipt: document.getElementById('receipt-line'),
  shareButton: document.getElementById('share-button'),
  copyButton: document.getElementById('copy-button'),
  developerLink: document.getElementById('developer-link'),
};

async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.message || 'The request could not be completed.');
    error.code = payload.error;
    error.status = response.status;
    error.pick = payload.pick;
    throw error;
  }
  return payload;
}

function setNotice(message, type = 'info') {
  elements.notice.textContent = message;
  elements.notice.dataset.type = type;
  elements.notice.hidden = !message;
}

function formatDate(value) {
  if (!value) return 'Time not available';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function progressText(picked, total) {
  return `${picked} of ${total} picked`;
}

function pickLimitMessage(pick) {
  return window.PickPolicy.pickLimitMessage(pick);
}

function updateProgress() {
  const total = state.boxes.length;
  const picked = state.boxes.filter((box) => box.claimed).length;
  const percentage = total ? Math.round((picked / total) * 100) : 0;
  const isPaused = Boolean(state.round?.isPaused);
  elements.roundStatus.textContent = isPaused
    ? 'Paused'
    : total
      ? `${total} ${total === 1 ? 'box' : 'boxes'}`
      : 'No boxes yet';
  elements.progressCopy.textContent = isPaused
    ? 'Picking is paused. Existing picks remain saved.'
    : total
      ? progressText(picked, total)
      : 'The next contribution round will appear here.';
  elements.progressFill.style.width = `${percentage}%`;
  elements.progress.setAttribute('aria-valuenow', String(percentage));
  elements.grid.style.setProperty('--grid-columns', String(columnsFor(total)));
  elements.pausedState.hidden = !isPaused;
  elements.empty.hidden = total > 0 || isPaused;
  elements.grid.hidden = total === 0 || isPaused;

  if (state.myPick && !isPaused) {
    elements.yourPanel.hidden = false;
    elements.yourCopy.textContent = pickLimitMessage(state.myPick);
  } else {
    elements.yourPanel.hidden = true;
  }
}

function columnsFor(count) {
  if (count <= 6) return 2;
  if (count <= 30) return 3;
  return 4;
}

function renderBoxes() {
  elements.grid.replaceChildren();
  for (const box of state.boxes) {
    const isMine = state.myPick?.box_id === box.id;
    const lockedForVisitor = window.PickPolicy.isLockedForVisitor(box, state.myPick, isMine);
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = `box-tile${box.claimed ? ' is-claimed' : ''}${isMine ? ' is-mine' : ''}${lockedForVisitor ? ' is-session-locked' : ''}`;
    tile.disabled = box.claimed && !isMine;
    if (lockedForVisitor) tile.setAttribute('aria-disabled', 'true');
    tile.setAttribute(
      'aria-label',
      isMine
        ? 'Your picked number, open receipt'
        : box.claimed
          ? 'Already picked'
          : state.myPick
            ? `You already picked number ${state.myPick.number}. No more picks until this round ends.`
            : 'Tap to choose this box',
    );

    const stateLabel = document.createElement('span');
    stateLabel.className = 'tile-state';
    stateLabel.textContent = isMine
      ? 'Yours'
      : box.claimed
        ? 'Picked'
        : state.myPick
          ? 'Pick saved'
          : 'Tap to choose';
    const visual = document.createElement('span');
    visual.className = 'tile-visual';
    visual.setAttribute('aria-hidden', 'true');
    visual.textContent = isMine ? '✓' : box.claimed ? '•' : '—';
    tile.append(stateLabel, visual);
    tile.addEventListener('click', () => handleBoxClick(box, isMine));
    elements.grid.append(tile);
  }
  updateProgress();
}

function openReveal(pick) {
  if (!pick) return;
  elements.revealNumber.textContent = String(pick.number);
  const time = formatDate(pick.picked_at);
  const round = pick.round_name || state.round?.name || 'Current round';
  elements.receipt.textContent = `${pick.claimer_name} · ${time} · ${round}`;
  elements.revealDialog.showModal();
}

function handleBoxClick(box, isMine) {
  if (isMine) {
    openReveal(state.myPick);
    return;
  }
  if (!window.PickPolicy.canOpenClaimForm(box, state.myPick)) {
    if (state.myPick) setNotice(pickLimitMessage(state.myPick), 'warning');
    return;
  }
  state.selectedBoxId = box.id;
  elements.claimError.hidden = true;
  elements.claimName.value = '';
  elements.claimDialog.showModal();
  window.setTimeout(() => elements.claimName.focus(), 50);
}

async function loadConfig() {
  try {
    state.config = await request('/api/public/config');
    const message = encodeURIComponent('Hi, I need help with the Jummy Contribution app.');
    const recipient = state.config.developerNumber;
    elements.developerLink.href = recipient
      ? `https://wa.me/${recipient}?text=${message}`
      : `https://wa.me/?text=${message}`;
  } catch {
    // The public page remains usable if optional contact details are absent.
  }
}

async function loadBoxes() {
  try {
    const data = await request('/api/boxes');
    const snapshot = JSON.stringify({
      round: data.round,
      boxes: data.boxes || [],
      myPick: data.myPick || null,
    });
    if (snapshot !== lastBoxSnapshot) {
      lastBoxSnapshot = snapshot;
      state.round = data.round;
      state.boxes = data.boxes || [];
      state.myPick = data.myPick || null;
      elements.roundName.textContent = state.round?.name || 'Current round';
      renderBoxes();
    }
    setNotice(state.myPick ? pickLimitMessage(state.myPick) : '');
  } catch (error) {
    lastBoxSnapshot = '';
    state.round = null;
    state.boxes = [];
    state.myPick = null;
    renderBoxes();
    if (error.code === 'DATABASE_NOT_CONFIGURED') {
      setNotice('The Neon database still needs to be connected before this board can load.', 'warning');
    } else {
      setNotice(error.message || 'Could not load the current round. Please refresh to try again.', 'error');
    }
  } finally {
    elements.loading.hidden = true;
    elements.grid.setAttribute('aria-busy', 'false');
  }
}

elements.claimForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = elements.claimName.value.trim();
  if (!state.selectedBoxId || !name) return;

  elements.claimSubmit.disabled = true;
  elements.claimSubmit.textContent = 'Saving…';
  elements.claimError.hidden = true;
  try {
    const result = await request('/api/claim', {
      method: 'POST',
      body: JSON.stringify({ boxId: state.selectedBoxId, name }),
    });
    state.myPick = result.pick;
    elements.claimDialog.close();
    renderBoxes();
    openReveal(result.pick);
    setNotice(pickLimitMessage(result.pick), 'warning');
  } catch (error) {
    if (error.code === 'ALREADY_PICKED' && error.pick) {
      state.myPick = error.pick;
      elements.claimDialog.close();
      renderBoxes();
      setNotice(pickLimitMessage(error.pick), 'warning');
      return;
    }
    elements.claimError.textContent = error.message;
    elements.claimError.hidden = false;
    if (error.status === 409) await loadBoxes();
  } finally {
    elements.claimSubmit.disabled = false;
    elements.claimSubmit.textContent = 'Get my number';
  }
});

document.getElementById('view-pick-button').addEventListener('click', () => openReveal(state.myPick));

elements.shareButton.addEventListener('click', () => {
  if (!state.myPick) return;
  const text = `Jummy Contribution\nName: ${state.myPick.claimer_name}\nNumber picked: ${state.myPick.number}\nPicked: ${formatDate(state.myPick.picked_at)}\nRound: ${state.myPick.round_name || state.round?.name || 'Current round'}`;
  const recipient = state.config.shareNumber ? `/${state.config.shareNumber}` : '';
  window.open(`https://wa.me${recipient}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
});

elements.copyButton.addEventListener('click', async () => {
  if (!state.myPick) return;
  const text = `Jummy Contribution — ${state.myPick.claimer_name}, number ${state.myPick.number}, picked ${formatDate(state.myPick.picked_at)}.`;
  try {
    await navigator.clipboard.writeText(text);
    elements.copyButton.textContent = 'Copied';
  } catch {
    const fallback = document.createElement('textarea');
    fallback.value = text;
    fallback.setAttribute('readonly', '');
    fallback.style.position = 'fixed';
    fallback.style.opacity = '0';
    document.body.append(fallback);
    fallback.select();
    document.execCommand('copy');
    fallback.remove();
    elements.copyButton.textContent = 'Copied';
  }
  window.setTimeout(() => {
    elements.copyButton.textContent = 'Copy details';
  }, 1800);
});

document.querySelectorAll('[data-close]').forEach((button) => {
  button.addEventListener('click', () => {
    document.getElementById(button.dataset.close)?.close();
  });
});

document.querySelectorAll('dialog').forEach((dialog) => {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
});

loadConfig();
loadBoxes();
window.setInterval(loadBoxes, 8_000);
