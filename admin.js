const login = document.querySelector('#login');
const password = login.elements.password;
const signIn = login.querySelector('button[type="submit"]');
const actions = document.querySelector('#admin-actions');
const status = document.querySelector('#admin-status');
const report = document.querySelector('#report');
const refresh = document.querySelector('#refresh');
const logout = document.querySelector('#logout');
const reset = document.querySelector('#reset-responses');
const resetDialog = document.querySelector('#reset-dialog');
const resetForm = document.querySelector('#reset-form');
const cancelReset = document.querySelector('#cancel-reset');
const confirmReset = resetForm.querySelector('button[type="submit"]');
const resetError = document.querySelector('#reset-error');
let currentRound;
let roundToReset;

function displayRows(id, rows, columns, emptyMessage) {
  const body = document.querySelector(`#${id}-rows`);
  body.replaceChildren();
  if (!rows.length) {
    const cell = body.insertRow().insertCell();
    cell.colSpan = columns;
    cell.className = 'empty';
    cell.textContent = emptyMessage;
    return;
  }
  for (const values of rows) {
    const row = body.insertRow();
    for (const [text, className] of values) {
      const cell = row.insertCell();
      cell.textContent = text;
      if (className) cell.className = className;
    }
  }
}

function lock(message) {
  login.hidden = false;
  report.hidden = actions.hidden = true;
  for (const table of report.querySelectorAll('tbody')) table.replaceChildren();
  status.textContent = message;
}

function render({ mode, round, karuak, ark, mge }) {
  currentRound = round;
  const yes = ark.filter(person => person.attendance === 'yes').length;
  const voteCount = karuak.reduce((sum, item) => sum + item.count, 0);
  document.querySelector('#karuak-total').textContent = `${voteCount} ${voteCount === 1 ? 'vote' : 'votes'}`;
  document.querySelector('#ark-total').textContent = `${yes} playing · ${ark.length - yes} declined`;
  document.querySelector('#mge-total').textContent = `${mge.length} ${mge.length === 1 ? 'request' : 'requests'}`;
  displayRows('karuak', karuak.map(({ time, count }) => [[`${time} UTC`], [count]]), 2, 'No votes yet.');
  displayRows('ark', ark.map(({ player, attendance }) => [[player], attendance === 'yes' ? ['Playing', 'positive'] : ['Can’t play', 'negative']]), 2, 'No RSVPs yet.');
  displayRows('mge', mge.map(({ player, commander, skill1, skill2, skill3, skill4 }) => [[player], [commander], [[skill1, skill2, skill3, skill4].join('/')]]), 3, 'No requests yet.');
  login.hidden = true;
  report.hidden = actions.hidden = false;
  status.textContent = mode === 'supabase' ? `Round ${round} · Responses from all players.` : `Local preview · Round ${round}.`;
}

async function loadReport() {
  refresh.disabled = true;
  try {
    const response = await fetch('api/admin/responses', { cache: 'no-store' });
    if (response.status === 401) return lock('Enter your password to view event responses.');
    if (response.status === 404) return lock('Start the Kingdom 3507 server to use the admin panel.');
    if (!response.ok) throw new Error('Couldn’t load responses. Try refreshing.');
    render(await response.json());
    return true;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    refresh.disabled = false;
  }
}

login.addEventListener('submit', async event => {
  event.preventDefault();
  signIn.disabled = true;
  try {
    const response = await fetch('api/admin/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: password.value }),
    });
    if (response.status === 404) return lock('Start the Kingdom 3507 server to use the admin panel.');
    if (!response.ok) throw new Error((await response.json()).error);
    password.value = '';
    await loadReport();
  } catch (error) {
    status.textContent = error.message || 'Couldn’t sign in. Try again.';
  } finally {
    signIn.disabled = false;
  }
});

refresh.addEventListener('click', loadReport);
reset.addEventListener('click', () => {
  roundToReset = currentRound;
  resetError.hidden = true;
  resetDialog.showModal();
});
cancelReset.addEventListener('click', () => resetDialog.close());
resetDialog.addEventListener('cancel', event => { if (confirmReset.disabled) event.preventDefault(); });
resetForm.addEventListener('submit', async event => {
  event.preventDefault();
  cancelReset.disabled = confirmReset.disabled = true;
  resetError.hidden = true;
  try {
    const response = await fetch('api/admin/reset-responses', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ round: roundToReset }),
    });
    if (response.status === 401) {
      resetDialog.close();
      return lock('Your session expired. Sign in to manage responses.');
    }
    const data = await response.json();
    if (response.status === 409) {
      resetDialog.close();
      if (await loadReport()) status.textContent = `Round ${currentRound} is already active. Review it before starting another.`;
      return;
    }
    if (!response.ok) throw new Error(data.error);
    resetDialog.close();
    if (await loadReport()) status.textContent = `Round ${data.round} started. Archived ${data.archived} ${data.archived === 1 ? 'response' : 'responses'}.`;
  } catch (error) {
    resetError.textContent = error.message || 'Couldn’t start a new round. Refresh before trying again.';
    resetError.hidden = false;
  } finally {
    cancelReset.disabled = confirmReset.disabled = false;
  }
});
logout.addEventListener('click', async () => {
  try {
    const response = await fetch('api/admin/session', { method: 'DELETE' });
    if (!response.ok) throw new Error();
    lock('You’re signed out.');
    password.focus();
  } catch {
    status.textContent = 'Couldn’t sign out. Try again.';
  }
});

if (location.protocol === 'file:') lock('Start the Kingdom 3507 server to use the admin panel.');
else loadReport();
