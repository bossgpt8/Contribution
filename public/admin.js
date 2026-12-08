const elements = {
  loginCard: document.getElementById('login-card'),
  loginForm: document.getElementById('login-form'),
  loginPassword: document.getElementById('admin-password'),
  passwordToggle: document.getElementById('password-toggle'),
  loginError: document.getElementById('login-error'),
  setupNotice: document.getElementById('setup-notice'),
  workspace: document.getElementById('admin-workspace'),
  feedback: document.getElementById('admin-feedback'),
  boxesBody: document.getElementById('admin-boxes-body'),
  boxesEmpty: document.getElementById('boxes-empty'),
  rangeForm: document.getElementById('range-form'),
  rangePreview: document.getElementById('range-preview'),
  rangeError: document.getElementById('range-error'),
  rangeSuccess: document.getElementById('range-success'),
  repeatNumbers: document.getElementById('repeat-numbers'),
  repeatCountField: document.getElementById('repeat-count-field'),
  pauseButton: document.getElementById('pause-round-button'),
  pauseStatus: document.getElementById('pause-round-status'),
  summaryPicked: document.getElementById('summary-picked'),
  summaryLeft: document.getElementById('summary-left'),
  summaryTotal: document.getElementById('summary-total'),
  summaryRound: document.getElementById('summary-round'),
  picksBody: document.getElementById('picks-body'),
  picksEmpty: document.getElementById('picks-empty'),
  pickSearch: document.getElementById('pick-search'),
  pickSort: document.getElementById('pick-sort'),
  availableNumbers: document.getElementById('available-numbers'),
  historyList: document.getElementById('history-list'),
  historyEmpty: document.getElementById('history-empty'),
  archivedRounds: document.getElementById('archived-rounds-list'),
  notificationList: document.getElementById('notifications-list'),
  notificationEmpty: document.getElementById('notifications-empty'),
  notificationStatus: document.getElementById('notification-config-status'),
};

let pickSearchTimer = null;
let activeBoxCount = 0;
const adminModal = document.getElementById('admin-modal');
const adminModalForm = document.getElementById('admin-modal-form');
const adminModalTitle = document.getElementById('admin-modal-title');
const adminModalCopy = document.getElementById('admin-modal-copy');
const adminModalField = document.getElementById('admin-modal-field');
const adminModalInput = document.getElementById('admin-modal-input');
const adminModalError = document.getElementById('admin-modal-error');
let adminModalResolve = null;
let adminModalTrigger = null;

function finishAdminModal(value) {
  if (!adminModalResolve) return;
  const resolve = adminModalResolve;
  const trigger = adminModalTrigger;
  adminModalResolve = null;
  adminModalTrigger = null;
  adminModal.close();
  resolve(value);
  if (trigger?.isConnected) trigger.focus();
}

function openAdminModal({
  title,
  copy,
  confirmLabel = 'Continue',
  cancelLabel = 'Cancel',
  tone = 'neutral',
  inputLabel = '',
  inputValue = '',
  inputHint = '',
  inputExpected = '',
  inputMismatchText = 'That value does not match. Check it and try again.',
  eyebrow = 'Review this action',
}) {
  return new Promise((resolve) => {
    adminModalResolve = resolve;
    adminModalTrigger = document.activeElement;
    adminModal.dataset.tone = tone;
    document.getElementById('admin-modal-eyebrow').textContent = eyebrow;
    adminModalTitle.textContent = title;
    adminModalCopy.textContent = copy;
    document.getElementById('admin-modal-confirm').textContent = confirmLabel;
    document.getElementById('admin-modal-cancel').textContent = cancelLabel;
    adminModalField.hidden = !inputLabel;
    adminModalInput.value = inputValue;
    adminModalInput.required = Boolean(inputLabel);
    document.getElementById('admin-modal-input-label').textContent = inputLabel;
    document.getElementById('admin-modal-input-hint').textContent = inputHint;
    adminModalError.textContent = '';
    adminModalError.hidden = true;
    adminModalInput.removeAttribute('aria-invalid');
    if (inputExpected) {
      adminModalInput.dataset.expectedValue = inputExpected;
      adminModalInput.dataset.mismatchText = inputMismatchText;
    } else {
      delete adminModalInput.dataset.expectedValue;
      delete adminModalInput.dataset.mismatchText;
    }
    adminModal.showModal();
    if (inputLabel) {
      adminModalInput.focus();
      adminModalInput.select();
    } else {
      document.getElementById('admin-modal-cancel').focus();
    }
  });
}

function confirmInModal(options) {
  return openAdminModal(options).then((value) => value === true);
}

function promptInModal(options) {
  return openAdminModal(options).then((value) => typeof value === 'string' ? value : null);
}

adminModalForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (adminModalField.hidden) {
    finishAdminModal(true);
  } else if (!adminModalInput.value.trim()) {
    adminModalInput.focus();
    adminModalInput.setAttribute('aria-invalid', 'true');
    adminModalError.textContent = 'Enter a value to continue.';
    adminModalError.hidden = false;
  } else if (
    adminModalInput.dataset.expectedValue
    && adminModalInput.value !== adminModalInput.dataset.expectedValue
  ) {
    adminModalInput.focus();
    adminModalInput.setAttribute('aria-invalid', 'true');
    adminModalError.textContent = adminModalInput.dataset.mismatchText;
    adminModalError.hidden = false;
  } else {
    finishAdminModal(adminModalInput.value);
  }
});

adminModalInput.addEventListener('input', () => {
  adminModalInput.removeAttribute('aria-invalid');
  adminModalError.textContent = '';
  adminModalError.hidden = true;
});

document.getElementById('admin-modal-cancel').addEventListener('click', () => finishAdminModal(null));
adminModal.addEventListener('cancel', (event) => {
  event.preventDefault();
  finishAdminModal(null);
});
adminModal.addEventListener('click', (event) => {
  if (event.target === adminModal) finishAdminModal(null);
});
adminModal.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return;
  const focusable = [...adminModal.querySelectorAll('button:not([disabled]), input:not([disabled])')]
    .filter((element) => !element.closest('[hidden]'));
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

function setPasswordVisibility(visible) {
  elements.loginPassword.type = visible ? 'text' : 'password';
  const label = visible ? 'Hide password' : 'Show password';
  elements.passwordToggle.setAttribute('aria-label', label);
  elements.passwordToggle.title = label;
  elements.passwordToggle.setAttribute('aria-pressed', String(visible));
  elements.passwordToggle.querySelector('[data-password-icon="show"]').hidden = visible;
  elements.passwordToggle.querySelector('[data-password-icon="hide"]').hidden = !visible;
}

elements.passwordToggle.addEventListener('click', () => {
  setPasswordVisibility(elements.loginPassword.type === 'password');
});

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
    throw error;
  }
  return payload;
}

async function downloadFullBackup() {
  const response = await fetch('/api/admin/backup.json', {
    credentials: 'same-origin',
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.message || 'The backup could not be downloaded.');
  }

  const blob = await response.blob();
  const contentDisposition = response.headers.get('content-disposition') || '';
  const filename = contentDisposition.match(/filename="([^"]+)"/)?.[1]
    || `jummy-contribution-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function confirmBackupBeforeChange() {
  await downloadFullBackup();
  return confirmInModal({
    title: 'Keep your backup safe',
    copy: 'A full JSON backup download has started. Confirm that you can keep the file before continuing.',
    confirmLabel: 'I have the backup',
    cancelLabel: 'Cancel change',
    eyebrow: 'Backup checkpoint',
  });
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function setFeedback(message, kind = 'info') {
  elements.feedback.textContent = message || '';
  elements.feedback.dataset.kind = kind;
}

function showLogin() {
  elements.loginCard.hidden = false;
  elements.workspace.hidden = true;
}

function showWorkspace() {
  elements.loginCard.hidden = true;
  elements.workspace.hidden = false;
}

async function start() {
  try {
    const [session, config] = await Promise.all([
      request('/api/admin/session'),
      request('/api/public/config'),
    ]);
    const missing = [];
    if (!config.adminConfigured) missing.push('ADMIN_PASSWORD and SESSION_SECRET');
    if (!config.databaseConfigured) missing.push('NEON_DATABASE_URL');
    if (missing.length) {
      elements.setupNotice.textContent = `Setup needed: set ${missing.join(' and ')} in this deployment's environment variables before using admin features.`;
      elements.setupNotice.hidden = false;
    }
    if (session.authenticated) {
      showWorkspace();
      await loadOverview();
    } else {
      showLogin();
    }
  } catch (error) {
    showLogin();
    elements.loginError.textContent = error.message;
    elements.loginError.hidden = false;
  }
}

elements.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  elements.loginError.hidden = true;
  const submit = elements.loginForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    await request('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password: elements.loginPassword.value }),
    });
    elements.loginPassword.value = '';
    setPasswordVisibility(false);
    showWorkspace();
    await loadOverview();
  } catch (error) {
    elements.loginError.textContent = error.message;
    elements.loginError.hidden = false;
  } finally {
    submit.disabled = false;
  }
});

document.getElementById('logout-button').addEventListener('click', async () => {
  try {
    await request('/api/admin/logout', { method: 'POST' });
  } finally {
    setPasswordVisibility(false);
    showLogin();
  }
});

function renderOverview(data) {
  const boxes = data.boxes || [];
  const picks = data.picks || [];
  const round = data.round || null;
  activeBoxCount = boxes.length;
  elements.summaryPicked.textContent = String(picks.length);
  elements.summaryLeft.textContent = String(boxes.length - picks.length);
  elements.summaryTotal.textContent = String(boxes.length);
  elements.summaryRound.textContent = round
    ? `${round.name}${round.isPaused ? ' · Paused' : ''}`
    : 'No active round';
  elements.pauseButton.hidden = !round;
  elements.pauseButton.disabled = !round;
  elements.pauseButton.dataset.roundId = round?.id || '';
  elements.pauseButton.dataset.isPaused = String(Boolean(round?.isPaused));
  elements.pauseButton.textContent = round?.isPaused ? 'Resume public board' : 'Pause public board';
  elements.pauseStatus.hidden = !round?.isPaused;
  elements.boxesBody.replaceChildren();
  elements.boxesEmpty.hidden = boxes.length > 0;

  for (const box of boxes) {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td class="number-cell">${escapeHtml(box.number)}</td>
      <td><span class="status-pill ${box.pick_id ? '' : 'is-available'}">${box.pick_id ? 'Picked' : 'Available'}</span></td>
      <td>${escapeHtml(box.claimer_name || '—')}</td>
      <td>${escapeHtml(formatDate(box.picked_at))}</td>
    `;
    elements.boxesBody.append(row);
  }
  elements.rangeSuccess.hidden = true;
}

async function loadOverview() {
  try {
    const data = await request('/api/admin/overview');
    renderOverview(data);
    setFeedback('');
  } catch (error) {
    setFeedback(error.message, 'error');
  }
}

function rangePreviewText() {
  const from = Number(elements.rangeForm.elements.from.value);
  const to = Number(elements.rangeForm.elements.to.value);
  const skippedRaw = elements.rangeForm.elements.skipNumbers.value.trim();
  if (!elements.rangeForm.elements.from.value || !elements.rangeForm.elements.to.value) {
    return 'Choose start and end numbers from 1 to 100.';
  }
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to > 100) {
    return 'Choose a valid range from 1 to 100.';
  }

  const skipped = new Set();
  if (skippedRaw) {
    for (const raw of skippedRaw.split(',')) {
      const value = Number(raw.trim());
      if (!Number.isInteger(value) || value < from || value > to) {
        return 'Skipped numbers must be whole numbers inside the selected range.';
      }
      skipped.add(value);
    }
  }
  const numberCount = to - from + 1 - skipped.size;
  if (numberCount < 1) return 'At least one number must remain after skips.';
  const repeatCount = elements.repeatNumbers.checked
    ? Number(elements.rangeForm.elements.repeatCount.value)
    : 1;
  const total = numberCount * repeatCount;
  const skipSummary = skipped.size ? `, ${skipped.size} skipped` : '';
  const repeatSummary = repeatCount > 1 ? `, ${repeatCount} copies each` : '';
  const addNote = activeBoxCount
    ? ' Adding to the current round only fills missing copies.'
    : '';
  return `${total} ${total === 1 ? 'box' : 'boxes'}: ${numberCount} numbers from ${from} to ${to}${skipSummary}${repeatSummary}.${addNote}`;
}

function updateRangePreview() {
  elements.rangePreview.textContent = rangePreviewText();
}

function populateNumberSelect(select) {
  const options = document.createDocumentFragment();
  for (let number = 1; number <= 100; number += 1) {
    const option = document.createElement('option');
    option.value = String(number);
    option.textContent = String(number);
    options.append(option);
  }
  select.append(options);
}

populateNumberSelect(elements.rangeForm.elements.from);
populateNumberSelect(elements.rangeForm.elements.to);
elements.rangeForm.addEventListener('input', updateRangePreview);
elements.rangeForm.addEventListener('change', updateRangePreview);
elements.repeatNumbers.addEventListener('change', () => {
  elements.repeatCountField.hidden = !elements.repeatNumbers.checked;
  updateRangePreview();
});
updateRangePreview();

elements.rangeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  elements.rangeError.hidden = true;
  elements.rangeSuccess.hidden = true;
  const submitter = event.submitter;
  let mode = submitter?.dataset.mode || 'add';
  const body = {
    mode,
    from: Number(elements.rangeForm.elements.from.value),
    to: Number(elements.rangeForm.elements.to.value),
    skipNumbers: elements.rangeForm.elements.skipNumbers.value,
    roundName: elements.rangeForm.elements.roundName.value.trim(),
    repeatNumbers: elements.repeatNumbers.checked,
    repeatCount: elements.repeatNumbers.checked
      ? Number(elements.rangeForm.elements.repeatCount.value)
      : 1,
  };
  if (!elements.rangeForm.elements.from.value || !elements.rangeForm.elements.to.value) {
    elements.rangeError.textContent = 'Choose both a start and end number from 1 to 100.';
    elements.rangeError.hidden = false;
    (elements.rangeForm.elements.from.value ? elements.rangeForm.elements.to : elements.rangeForm.elements.from).focus();
    return;
  }
  if (mode === 'add' && !activeBoxCount) {
    const confirmed = await confirmInModal({
      title: 'Create the first round?',
      copy: 'There is no active round. This range will become the first set of contribution numbers.',
      confirmLabel: 'Create first round',
      eyebrow: 'New round',
    });
    if (!confirmed) return;
  }

  submitter.disabled = true;
  try {
    let result;
    try {
      result = await request('/api/admin/boxes/range', {
        method: 'POST',
        body: JSON.stringify(body),
      });
    } catch (error) {
      if (error.code === 'CONFIRM_REPLACE_REQUIRED' && mode === 'new') {
        const confirmed = await confirmInModal({
          title: 'Replace the current round?',
          copy: 'The current round will be archived and a new one will start. Existing picks remain in history.',
          confirmLabel: 'Review backup',
          tone: 'danger',
          eyebrow: 'Replace round',
        });
        if (!confirmed) return;
        if (!await confirmBackupBeforeChange()) return;
        mode = 'replace';
        result = await request('/api/admin/boxes/range', {
          method: 'POST',
          body: JSON.stringify({ ...body, mode }),
        });
      } else {
        throw error;
      }
    }
    elements.rangeSuccess.textContent = result.message;
    elements.rangeSuccess.hidden = false;
    if (mode !== 'add') elements.rangeForm.elements.roundName.value = '';
    await loadOverview();
    updateRangePreview();
  } catch (error) {
    elements.rangeError.textContent = error.message;
    elements.rangeError.hidden = false;
  } finally {
    submitter.disabled = false;
  }
});

document.getElementById('archive-button').addEventListener('click', async () => {
  if (!activeBoxCount) {
    setFeedback('There is no active round to archive.');
    return;
  }
  const confirmed = await confirmInModal({
    title: 'Archive the active round?',
    copy: 'Its picks and history will be kept for review. This does not permanently delete data.',
    confirmLabel: 'Review backup',
    tone: 'danger',
    eyebrow: 'Archive round',
  });
  if (!confirmed) return;
  try {
    if (!await confirmBackupBeforeChange()) return;
    const result = await request('/api/admin/boxes/range', {
      method: 'POST',
      body: JSON.stringify({ mode: 'delete' }),
    });
    setFeedback(result.message, 'success');
    await loadOverview();
  } catch (error) {
    setFeedback(error.message, 'error');
  }
});

elements.pauseButton.addEventListener('click', async () => {
  const roundId = elements.pauseButton.dataset.roundId;
  if (!roundId) {
    setFeedback('There is no active round to pause or resume.');
    return;
  }

  const isPaused = elements.pauseButton.dataset.isPaused === 'true';
  elements.pauseButton.disabled = true;
  try {
    const result = await request(`/api/admin/rounds/${encodeURIComponent(roundId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPaused: !isPaused }),
    });
    setFeedback(result.message, 'success');
    await loadOverview();
  } catch (error) {
    setFeedback(error.message, 'error');
  } finally {
    elements.pauseButton.disabled = false;
  }
});

document.getElementById('backup-button').addEventListener('click', async () => {
  try {
    await downloadFullBackup();
    setFeedback('Full backup download started. Store the file somewhere safe.', 'success');
  } catch (error) {
    setFeedback(error.message, 'error');
  }
});

async function loadPicks() {
  try {
    const params = new URLSearchParams({
      search: elements.pickSearch.value.trim(),
      sort: elements.pickSort.value,
    });
    const data = await request(`/api/admin/picks?${params}`);
    elements.picksBody.replaceChildren();
    elements.picksEmpty.hidden = data.picks.length > 0;
    for (const pick of data.picks) {
      const row = document.createElement('tr');
      row.innerHTML = `
        <td class="number-cell">${escapeHtml(pick.number)}</td>
        <td>${escapeHtml(pick.name)}</td>
        <td>${escapeHtml(formatDate(pick.pickedAt))}</td>
        <td>
          <div class="row-actions">
            <button class="small-action" type="button" data-action="edit" data-id="${escapeHtml(pick.id)}" data-name="${escapeHtml(pick.name)}">Fix name</button>
            <button class="small-action danger" type="button" data-action="release" data-id="${escapeHtml(pick.id)}" data-number="${escapeHtml(pick.number)}">Release</button>
          </div>
        </td>
      `;
      elements.picksBody.append(row);
    }
    elements.availableNumbers.textContent = data.available.length
      ? data.available.join(', ')
      : 'No numbers are available.';
  } catch (error) {
    setFeedback(error.message, 'error');
  }
}

elements.pickSearch.addEventListener('input', () => {
  window.clearTimeout(pickSearchTimer);
  pickSearchTimer = window.setTimeout(loadPicks, 180);
});
elements.pickSort.addEventListener('change', loadPicks);

elements.picksBody.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = button.dataset.id;
  if (button.dataset.action === 'edit') {
    const name = await promptInModal({
      title: 'Correct pick name',
      copy: 'Update the name attached to this contribution. The correction will be recorded in history.',
      confirmLabel: 'Save correction',
      inputLabel: 'Correct name',
      inputValue: button.dataset.name,
      eyebrow: 'Pick details',
    });
    if (name === null || !name.trim()) return;
    try {
      await request(`/api/admin/picks/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() }),
      });
      setFeedback('Name updated. The correction is recorded in history.', 'success');
      await Promise.all([loadPicks(), loadOverview()]);
    } catch (error) {
      setFeedback(error.message, 'error');
    }
  }
  if (button.dataset.action === 'release') {
    const confirmed = await confirmInModal({
      title: `Release number ${button.dataset.number}?`,
      copy: 'The original pick will remain in history, and this box will become available again.',
      confirmLabel: 'Release number',
      tone: 'danger',
      eyebrow: 'Release pick',
    });
    if (!confirmed) return;
    try {
      await request(`/api/admin/picks/${encodeURIComponent(id)}/release`, { method: 'POST' });
      setFeedback('Pick released. The original record remains in history.', 'success');
      await Promise.all([loadPicks(), loadOverview()]);
    } catch (error) {
      setFeedback(error.message, 'error');
    }
  }
});

document.getElementById('copy-list-button').addEventListener('click', async () => {
  try {
    const data = await request('/api/admin/picks?sort=number');
    const text = data.picks.map((pick) => `${pick.number} – ${pick.name}`).join(', ');
    await navigator.clipboard.writeText(text || 'No picks yet.');
    setFeedback('Pick list copied.', 'success');
  } catch (error) {
    setFeedback(error.message, 'error');
  }
});

document.getElementById('print-button').addEventListener('click', () => window.print());

function titleForAction(action) {
  const titles = {
    pick_claimed: 'Number picked',
    pick_released: 'Pick released',
    pick_name_changed: 'Name corrected',
    boxes_added: 'Numbers added',
    boxes_created: 'New range created',
    round_archived: 'Round archived',
    round_paused: 'Public board paused',
    round_resumed: 'Public board resumed',
    round_deleted: 'Round permanently deleted',
    round_restored: 'Round restored',
  };
  return titles[action] || action.replaceAll('_', ' ');
}

async function loadHistory() {
  try {
    const data = await request('/api/admin/history');
    elements.historyList.replaceChildren();
    elements.historyEmpty.hidden = data.events.length > 0;
    for (const event of data.events) {
      const item = document.createElement('article');
      item.className = 'history-item';
      const detail = event.afterData?.number
        ? `Number ${event.afterData.number}${event.afterData.name ? ` · ${event.afterData.name}` : ''}`
        : event.afterData?.addedCount !== undefined
          ? `${event.afterData.addedCount} boxes added to ${event.afterData.roundName || 'round'}${event.afterData.repeatCount > 1 ? ` · ${event.afterData.repeatCount} copies each` : ''}`
          : event.beforeData?.name || '';
      item.innerHTML = `
        <div>
          <strong>${escapeHtml(titleForAction(event.action))}</strong>
          <p>${escapeHtml(detail)}</p>
        </div>
        <time class="history-time">${escapeHtml(formatDate(event.createdAt))}</time>
      `;
      elements.historyList.append(item);
    }

    elements.archivedRounds.replaceChildren();
    if (!data.archivedRounds.length) {
      elements.archivedRounds.innerHTML = '<p class="muted-copy">No archived rounds yet.</p>';
    } else {
      const list = document.createElement('div');
      list.className = 'archived-round-list';
      for (const round of data.archivedRounds) {
        const item = document.createElement('article');
        item.className = 'archived-round-item';
        item.innerHTML = `
          <strong>${escapeHtml(round.name)}</strong>
          <p>Archived ${escapeHtml(formatDate(round.archivedAt))}</p>
          <div class="archived-round-actions">
            <button class="small-action" type="button" data-view-round="${escapeHtml(round.id)}">View round</button>
            <button class="small-action danger" type="button" data-delete-round="${escapeHtml(round.id)}" data-round-name="${escapeHtml(round.name)}">Delete permanently</button>
          </div>
        `;
        list.append(item);
      }
      elements.archivedRounds.append(list);
    }
  } catch (error) {
    setFeedback(error.message, 'error');
  }
}

elements.archivedRounds.addEventListener('click', async (event) => {
  const deleteButton = event.target.closest('button[data-delete-round]');
  if (deleteButton) {
    await deleteArchivedRound(deleteButton);
    return;
  }
  const button = event.target.closest('button[data-view-round]');
  if (!button) return;
  try {
    const data = await request(`/api/admin/rounds/${encodeURIComponent(button.dataset.viewRound)}`);
    document.getElementById('archived-round-title').textContent = `${data.round.name} · archived ${formatDate(data.round.archivedAt)}`;
    const restoreButton = document.getElementById('restore-round-button');
    restoreButton.dataset.roundId = data.round.id;
    restoreButton.hidden = false;
    const deleteButton = document.getElementById('delete-round-button');
    deleteButton.dataset.roundId = data.round.id;
    deleteButton.dataset.roundName = data.round.name;
    deleteButton.hidden = false;
    const list = document.getElementById('archived-round-picks');
    list.replaceChildren();
    if (!data.picks.length) {
      list.textContent = 'No picks were recorded in this round.';
    } else {
      for (const pick of data.picks) {
        const item = document.createElement('p');
        item.textContent = `${pick.number} — ${pick.name} · ${formatDate(pick.pickedAt)}${pick.releasedAt ? ' · released' : ''}`;
        list.append(item);
      }
    }
    document.getElementById('archived-round-detail').hidden = false;
  } catch (error) {
    setFeedback(error.message, 'error');
  }
});

document.getElementById('restore-round-button').addEventListener('click', async (event) => {
  const roundId = event.currentTarget.dataset.roundId;
  if (!roundId) return;
  if (!await confirmInModal({
    title: 'Restore this archived round?',
    copy: 'The current round, if any, will be archived first. The archived round and its picks will become active again.',
    confirmLabel: 'Review backup',
    tone: 'danger',
    eyebrow: 'Restore round',
  })) return;
  try {
    if (!await confirmBackupBeforeChange()) return;
    const result = await request(`/api/admin/rounds/${encodeURIComponent(roundId)}/restore`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    setFeedback(result.message, 'success');
    await loadOverview();
    await loadHistory();
  } catch (error) {
    setFeedback(error.message, 'error');
  }
});

async function deleteArchivedRound(button) {
  const roundId = button.dataset.roundId || button.dataset.deleteRound;
  const roundName = button.dataset.roundName;
  if (!roundId || !roundName) return;

  const confirmed = await confirmInModal({
    title: 'Permanently delete this round?',
    copy: `“${roundName}” and all its boxes, picks, and notification records will be permanently deleted. This cannot be undone in the app.`,
    confirmLabel: 'Continue to backup',
    tone: 'danger',
    eyebrow: 'Permanent deletion',
  });
  if (!confirmed || !await confirmBackupBeforeChange()) return;

  const typedName = await promptInModal({
    title: 'Confirm the round name',
    copy: 'For an additional safeguard, type the archived round name exactly as shown below.',
    confirmLabel: 'Delete permanently',
    tone: 'danger',
    eyebrow: 'Final confirmation',
    inputLabel: 'Round name',
    inputHint: `Enter exactly: ${roundName}`,
    inputExpected: roundName,
    inputMismatchText: 'That name is not an exact match. Check the round name and try again.',
  });
  if (typedName === null) return;

  button.disabled = true;
  try {
    const result = await request(`/api/admin/rounds/${encodeURIComponent(roundId)}`, {
      method: 'DELETE',
      body: JSON.stringify({ backupConfirmed: true }),
    });
    setFeedback(result.message, 'success');
    document.getElementById('archived-round-detail').hidden = true;
    await loadOverview();
    await loadHistory();
  } catch (error) {
    setFeedback(error.message, 'error');
  } finally {
    button.disabled = false;
  }
}

document.getElementById('delete-round-button').addEventListener('click', async (event) => {
  await deleteArchivedRound(event.currentTarget);
});

async function loadNotifications() {
  try {
    const data = await request('/api/admin/notifications');
    elements.notificationStatus.textContent = data.configured
      ? 'Bot connection is configured. Failed sends are retried automatically.'
      : 'Set BOT_URL, BOT_SECRET, and ADMIN_WHATSAPP_NUMBER to enable WhatsApp notifications.';
    elements.notificationList.replaceChildren();
    elements.notificationEmpty.hidden = data.notifications.length > 0;
    for (const notification of data.notifications) {
      const item = document.createElement('article');
      item.className = 'notification-item';
      const status = notification.status[0].toUpperCase() + notification.status.slice(1);
      item.innerHTML = `
        <div>
          <strong>Number ${escapeHtml(notification.number)} · ${escapeHtml(notification.name)}</strong>
          <p>${escapeHtml(status)} · ${escapeHtml(formatDate(notification.sentAt || notification.createdAt))}</p>
          ${notification.lastError ? `<p class="notification-error">${escapeHtml(notification.lastError)}</p>` : ''}
        </div>
        ${notification.status === 'failed' ? `<button class="small-action" type="button" data-retry="${escapeHtml(notification.id)}">Retry</button>` : ''}
      `;
      elements.notificationList.append(item);
    }
  } catch (error) {
    setFeedback(error.message, 'error');
  }
}

elements.notificationList.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-retry]');
  if (!button) return;
  button.disabled = true;
  try {
    const result = await request(`/api/admin/notifications/${encodeURIComponent(button.dataset.retry)}/retry`, {
      method: 'POST',
    });
    setFeedback(result.configured ? 'Notification retry started.' : 'Notification is queued until the bot is configured.', 'success');
    await loadNotifications();
  } catch (error) {
    setFeedback(error.message, 'error');
  }
});

document.querySelectorAll('.tab-button').forEach((button) => {
  button.addEventListener('click', async () => {
    document.querySelectorAll('.tab-button').forEach((tab) => {
      tab.classList.toggle('active', tab === button);
      tab.setAttribute('aria-selected', String(tab === button));
    });
    document.querySelectorAll('[data-panel]').forEach((panel) => {
      const active = panel.dataset.panel === button.dataset.tab;
      panel.hidden = !active;
      panel.classList.toggle('active', active);
    });

    if (button.dataset.tab === 'picks') await loadPicks();
    if (button.dataset.tab === 'history') await loadHistory();
    if (button.dataset.tab === 'notifications') await loadNotifications();
  });
});

window.setInterval(() => {
  if (elements.workspace.hidden) return;
  const activeTab = document.querySelector('.tab-button.active')?.dataset.tab;
  loadOverview();
  if (activeTab === 'picks') loadPicks();
  if (activeTab === 'history') loadHistory();
  if (activeTab === 'notifications') loadNotifications();
}, 8_000);

start();
updateRangePreview();
