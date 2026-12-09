const { skillNames, isTime, normalize, fields: responseFields } = KingdomResponses;
const arkSchedule = 'Sunday · 20:00 UTC';
const attendanceLabel = response => response.attendance === 'yes' ? 'Playing' : 'Can’t play';

const events = [
  {
    id: 'karuak', name: 'The Karuak Ceremony', type: 'PvE · Alliance bosses', icon: '✦',
    description: 'Suggest the UTC time that works best for your Karuak boss fights.',
    action: 'Suggest a time', label: 'Karuak availability', save: 'Save my time',
    instructions: 'Type a UTC hour from 0 to 23. Add minutes if you like, such as 18:30.',
    summary: response => `${response.time} UTC`,
  },
  {
    id: 'osiris', name: 'Ark of Osiris', type: arkSchedule, icon: '◈',
    description: 'Tell leadership whether you can join the Sunday match.',
    action: 'RSVP', label: 'Ark RSVP', save: 'Save my RSVP',
    instructions: `${arkSchedule}. Enter your in-game name and let us know if you can play.`,
    summary: response => `${response.player} · ${attendanceLabel(response)}`,
    cardSummary: response => `RSVP · ${attendanceLabel(response)}`,
  },
  {
    id: 'governor', name: 'Mightiest Governor Event', type: 'Kingdom · Competition', icon: '♜',
    description: 'Request an MGE commander and share your current skill levels.',
    action: 'Request a commander', label: 'MGE commander request', save: 'Save my request',
    instructions: 'Enter your in-game name, the commander you want, and the levels you have on that commander today.',
    summary: response => `${response.commander} · ${skillNames.map(name => response[name]).join('/')}`,
    cardSummary: () => 'Request saved',
  },
];
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const motionPreview = new URLSearchParams(location.search).get('motion') === 'on';
const responseStorage = {
  key: 'kingdom-3507:responses:v2',
  read() {
    try {
      const raw = localStorage.getItem(this.key);
      if (raw === null) {
        const previous = JSON.parse(localStorage.getItem('kingdom-3507:votes:v1'));
        return isTime(previous?.karuak) ? { karuak: { time: previous.karuak } } : {};
      }
      const data = JSON.parse(raw);
      return Object.fromEntries(events.map(event => [event.id, normalize(event.id, data?.[event.id])]).filter(([, value]) => value));
    } catch {
      return {};
    }
  },
  write(responses) {
    try {
      localStorage.setItem(this.key, JSON.stringify(responses));
      return true;
    } catch {
      return false;
    }
  },
};

const grid = document.querySelector('#event-grid');
const responseList = document.querySelector('#response-list');
const dialog = document.querySelector('#event-dialog');
const form = document.querySelector('#event-form');
const fieldsets = [...form.querySelectorAll('[data-fields]')];
const karuakTime = form.querySelector('[name="time"]');
const karuakLocal = document.querySelector('#karuak-local');
const clearButton = document.querySelector('#clear-response');
const saveButton = form.querySelector('button[type="submit"]');
const responseError = document.querySelector('#response-error');
const responseStatus = document.querySelector('#response-status');
const toast = document.querySelector('#toast');
const clock = document.querySelector('#utc-clock');
const utcFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const localFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
let responses = {};
let backendMode = null;
let responseRound;
let saving = false;
let activeEvent = null;
let opener = null;
let toastTimer;

grid.innerHTML = events.map((event, index) => `
  <article class="event-card reveal" data-event="${event.id}" style="--delay: ${index * 85}ms">
    <div class="card-art" aria-hidden="true"></div>
    <div class="card-content">
      <div class="event-meta"><span class="event-icon" aria-hidden="true">${event.icon}</span><span>${event.type}</span></div>
      <h3>${event.name}</h3>
      <p>${event.description}</p>
      <button class="button button-outline event-button" type="button" data-open="${event.id}"><span></span><span aria-hidden="true">↗</span></button>
    </div>
  </article>`).join('');

responseList.innerHTML = events.map(event => `
  <li><span>${event.name}</span><button class="ballot-time" type="button" data-open="${event.id}"></button></li>`).join('');

const skillOptions = Array.from({ length: 6 }, (_, level) => `<option value="${level}">${level}</option>`).join('');
document.querySelector('#skill-fields').innerHTML = skillNames.map((name, index) => `
  <label class="form-field">Skill ${index + 1}<select name="${name}" required><option value="">Level</option>${skillOptions}</select></label>`).join('');

function updateResponses() {
  for (const event of events) {
    const response = responses[event.id];
    const cardButton = grid.querySelector(`[data-open="${event.id}"]`);
    const rowButton = responseList.querySelector(`[data-open="${event.id}"]`);
    const summary = response ? event.summary(response) : event.action;
    const accessibleName = response ? `Edit ${event.label}: ${summary}` : `${event.action} for ${event.name}`;
    cardButton.firstElementChild.textContent = response ? (event.cardSummary ?? event.summary)(response) : event.action;
    cardButton.classList.toggle('saved', Boolean(response));
    cardButton.setAttribute('aria-label', accessibleName);
    rowButton.textContent = summary;
    rowButton.setAttribute('aria-label', accessibleName);
  }
  document.querySelector('#response-count').textContent = Object.keys(responses).length;
}

function parseKaruakTime(input) {
  const match = /^([01]?\d|2[0-3])(?::([0-5]\d))?$/.exec(input.trim());
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2] ?? '00'}`;
}

function updateLocalTime() {
  const raw = karuakTime.value;
  const time = parseKaruakTime(raw);
  karuakTime.setCustomValidity(raw && !time ? 'Enter an hour from 0 to 23, or a time from 00:00 to 23:59.' : '');
  const today = new Date().toISOString().slice(0, 10);
  karuakLocal.textContent = time ? `Your local time · ${localFormat.format(new Date(`${today}T${time}:00Z`))}` : 'Your local time will appear here.';
}

function openEvent(id, button) {
  activeEvent = events.find(event => event.id === id);
  if (!activeEvent) return;
  opener = button;
  responseError.hidden = true;
  const response = responses[id];
  form.reset();
  for (const fields of fieldsets) {
    fields.hidden = fields.disabled = fields.dataset.fields !== id;
  }
  const activeFields = fieldsets.find(fields => fields.dataset.fields === id);
  for (const input of activeFields.querySelectorAll('input, select')) {
    const value = response?.[input.name] ?? '';
    if (input.type === 'radio') input.checked = input.value === value;
    else input.value = value;
  }
  document.querySelector('#dialog-title').textContent = activeEvent.name;
  document.querySelector('#dialog-label').textContent = activeEvent.label;
  document.querySelector('#dialog-description').textContent = activeEvent.instructions;
  document.querySelector('#save-label').textContent = activeEvent.save;
  clearButton.hidden = !response;
  updateLocalTime();
  dialog.showModal();
  document.documentElement.classList.add('has-dialog');
  activeFields.querySelector('input').focus();
}

function announce(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add('is-visible');
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 5000);
}

async function loadResponses() {
  if (location.protocol !== 'file:') {
    try {
      const result = await fetch('api/responses', { cache: 'no-store' });
      if (result.status !== 404) {
        if (!result.ok) throw new Error('Response service unavailable.');
        const state = await result.json();
        responses = state.responses;
        backendMode = state.mode;
        responseRound = state.round;
        responseStatus.textContent = state.mode === 'supabase' ? 'Your responses are saved for kingdom leadership.' : 'Responses are saved to this preview server.';
        updateResponses();
        return;
      }
    } catch {
      responseStatus.textContent = 'The response server is unavailable. Refresh to retry.';
      return;
    }
  }
  backendMode = 'browser';
  responses = responseStorage.read();
  responseStatus.textContent = 'Offline preview. Responses stay in this browser.';
  updateResponses();
}

async function saveResponse(response) {
  const event = activeEvent;
  if (!event || saving) return;
  saving = true;
  saveButton.disabled = clearButton.disabled = true;
  responseError.hidden = true;
  try {
    await responsesReady;
    if (!backendMode) throw new Error('The response server is unavailable. Refresh to retry.');
    if (backendMode !== 'browser') {
      const headers = { 'X-Kingdom-Round': String(responseRound) };
      const result = await fetch(`api/responses/${event.id}`, response ? {
        method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(response),
      } : { method: 'DELETE', headers });
      const body = await result.json();
      if (result.status === 409) {
        dialog.close();
        await loadResponses();
        announce(body.error);
        return;
      }
      if (!result.ok) throw new Error(body.error);
    }
    if (response) responses[event.id] = response;
    else delete responses[event.id];
    const persisted = backendMode !== 'browser' || responseStorage.write(responses);
    updateResponses();
    dialog.close();
    const action = response ? 'saved' : 'cleared';
    announce(`${event.label} ${action}${persisted ? '' : ' for this session only'}.`);
  } catch (error) {
    responseError.textContent = error.message || 'Couldn’t save this response. Try again.';
    responseError.hidden = false;
  } finally {
    saving = saveButton.disabled = clearButton.disabled = false;
  }
}

const responsesReady = loadResponses();
document.addEventListener('click', async event => {
  const button = event.target.closest('button[data-open]');
  if (!button) return;
  await responsesReady;
  if (!dialog.open) openEvent(button.dataset.open, button);
});
karuakTime.addEventListener('input', updateLocalTime);
form.addEventListener('submit', event => {
  event.preventDefault();
  if (!activeEvent) return;
  const data = new FormData(form);
  if (activeEvent.id === 'karuak') {
    const time = parseKaruakTime(karuakTime.value);
    if (!time) return;
    data.set('time', time);
  }
  const response = normalize(activeEvent.id, Object.fromEntries(responseFields[activeEvent.id].map(name => [name, data.get(name)])));
  if (response) saveResponse(response);
});
clearButton.addEventListener('click', () => saveResponse(null));
document.querySelector('#close-dialog').addEventListener('click', () => { if (!saving) dialog.close(); });
dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
dialog.addEventListener('close', () => {
  document.documentElement.classList.remove('has-dialog');
  opener?.focus({ preventScroll: true });
  activeEvent = null;
});
window.addEventListener('storage', event => {
  if (backendMode !== 'browser' || (event.key !== responseStorage.key && event.key !== null)) return;
  responses = responseStorage.read();
  updateResponses();
});

function updateClock() { clock.textContent = utcFormat.format(new Date()); }
updateClock();
setInterval(updateClock, 1000);
updateResponses();

function startPreloader(animate) {
  const preloader = document.querySelector('#preloader');
  const percent = document.querySelector('#loading-percent');
  const artwork = ['fortress', 'karuak', 'osiris', 'governor'];
  const started = performance.now();
  const fillDuration = 1450;
  let completed = 0;
  let lastPercent = 0;
  preloader.hidden = false;

  const images = artwork.map(name => new Promise(resolve => {
    const image = new Image();
    image.onload = image.onerror = () => {
      completed++;
      resolve();
    };
    image.src = `assets/${name}.webp`;
  }));

  function showProgress(now) {
    const paced = Math.max(0, now - started) / fillDuration * 100;
    const progress = Math.min(completed / artwork.length * 100, paced);
    preloader.style.setProperty('--load-progress', `${progress}%`);
    const displayed = Math.floor(progress);
    if (displayed !== lastPercent) {
      percent.textContent = `${displayed}%`;
      lastPercent = displayed;
    }
  }

  let progressFrame;
  function animateProgress(now) {
    showProgress(now);
    if (lastPercent < 100) progressFrame = requestAnimationFrame(animateProgress);
  }
  progressFrame = requestAnimationFrame(animateProgress);

  const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
  Promise.race([Promise.all([Promise.all(images), delay(1650)]), delay(2400)]).then(() => {
    cancelAnimationFrame(progressFrame);
    showProgress(performance.now());
    if (!animate) {
      preloader.hidden = true;
      return;
    }
    preloader.classList.add('is-done');
    document.documentElement.classList.add('intro-ready');
    setTimeout(() => { preloader.hidden = true; }, 420);
  });
}

const animateMotion = motionPreview || !motion.matches;
if (motionPreview) document.documentElement.classList.add('motion-opt-in');
startPreloader(animateMotion);

if ('IntersectionObserver' in window) {
  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-visible');
      reveal.unobserve(entry.target);
    }
  }, { threshold: 0.14 });
  for (const item of document.querySelectorAll('.reveal')) {
    item.classList.add('will-reveal');
    reveal.observe(item);
  }
}

if (animateMotion) document.documentElement.classList.add('motion-enabled');

if (window.matchMedia('(any-hover: hover) and (any-pointer: fine)').matches) {
  const offset = (coordinate, start, size) => Math.max(-1, Math.min(1, (coordinate - start) / size * 2 - 1));

  for (const card of grid.querySelectorAll('.event-card')) {
    let frame = 0;
    let pointer;

    card.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch') return;
      pointer = event;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const bounds = grid.getBoundingClientRect();
        const x = offset(pointer.clientX, bounds.left + card.offsetLeft, card.offsetWidth);
        const y = offset(pointer.clientY, bounds.top + card.offsetTop, card.offsetHeight);
        const reduce = motion.matches && !motionPreview;
        const distance = reduce ? 5 : 9;
        card.style.setProperty('--cursor-x', `${x * distance}px`);
        card.style.setProperty('--cursor-y', `${y * distance}px`);
        card.style.setProperty('--rx', `${reduce ? 0 : -y * 3.5}deg`);
        card.style.setProperty('--ry', `${reduce ? 0 : x * 4}deg`);
      });
    });

    function resetTracking() {
      cancelAnimationFrame(frame);
      frame = 0;
      for (const property of ['--cursor-x', '--cursor-y', '--rx', '--ry']) card.style.removeProperty(property);
    }
    card.addEventListener('pointerleave', resetTracking);
    card.addEventListener('pointercancel', resetTracking);
  }
}
